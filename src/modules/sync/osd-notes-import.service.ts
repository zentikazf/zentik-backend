import { Injectable, Logger } from '@nestjs/common';
import { Prisma, TicketEventSource, TicketEventType, TicketStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AppConfigService } from '../../config/app.config';
import { businessWallTime } from '../../common/utils/business-time';
import { OutboxService } from './outbox.service';
import { OnnixClientService } from './onnix-client.service';
import { OnnixUpstreamError } from './errors';
import { OnnixTicketComentario } from './types/onnix.types';

/** OSDN-R3/R4: un ticket resuelto o cerrado se sigue leyendo durante 7 dias. */
const RECENT_CLOSE_MS = 7 * 24 * 60 * 60 * 1000;

/** El `[Nombre] ` con el que Zentik firma lo que manda a OSD (prefijo de `processComment`). */
const AUTHOR_PREFIX = /^\[[^\]]*\] /;

interface ImportCounts {
  tickets: number;
  imported: number;
  skippedPublic: number;
  skippedOwn: number;
  duplicates: number;
  deferred: number;
  failed: number;
}

/**
 * Trae a Zentik las notas internas que el equipo escribe en OSD (spec osd-notas-entrantes).
 *
 * Lo corre `SyncDispatcherService.tick()` cada 20 minutos, solo con `ONNIX_NOTES_IMPORT_ENABLED=true` (OSDN-R1).
 * Cada nota entra como una entrada `COMMENT_ADDED` del historial del ticket, con el id de OSD en `externalId`.
 *
 * Escribe SOLO en `ticket_events`, directo con Prisma: no pasa por servicios con emisores, no encola nada a OSD
 * (OSDN-R11) y no toca el ticket ni avisa a nadie (OSDN-R12). Por eso una nota importada nunca vuelve a OSD.
 *
 * Nunca loggea los textos: son la conversacion del equipo sobre un cliente.
 */
@Injectable()
export class OsdNotesImportService {
  private readonly logger = new Logger(OsdNotesImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly outbox: OutboxService,
    private readonly onnix: OnnixClientService,
  ) {}

  async importAll(traceId: string, now: Date = new Date()): Promise<ImportCounts> {
    const startedMs = Date.now();
    const counts: ImportCounts = {
      tickets: 0,
      imported: 0,
      skippedPublic: 0,
      skippedOwn: 0,
      duplicates: 0,
      deferred: 0,
      failed: 0,
    };

    for (const { ticketId, code } of await this.linkedTickets(now)) {
      counts.tickets += 1;
      try {
        await this.importTicket(ticketId, code, now, counts, traceId);
      } catch (e) {
        // OSDN-R15: el ticket y el error, nunca el mensaje crudo (un error de Prisma puede traer los datos).
        counts.failed += 1;
        this.logger.warn(
          `onnix-notes-import fallo un ticket (el proximo ciclo lo reintenta) ticketId=${ticketId} ` +
            `code=${code} error=${describeError(e)} traceId=${traceId}`,
        );
      }
    }

    this.logger.log(
      `onnix-notes-import tickets=${counts.tickets} imported=${counts.imported} ` +
        `skippedPublic=${counts.skippedPublic} skippedOwn=${counts.skippedOwn} ` +
        `duplicates=${counts.duplicates} deferred=${counts.deferred} failed=${counts.failed} ` +
        `ms=${Date.now() - startedMs} traceId=${traceId}`,
    );
    return counts;
  }

  /**
   * Tickets vinculados a OSD de las orgs de `ONNIX_SYNC_ORG_IDS`: abiertos (OSDN-R2) o resueltos/cerrados hace
   * menos de 7 dias (OSDN-R3, R4). El vinculo es la fila TICKET_CREATED sincronizada, que guarda el code de OSD.
   *
   * `resolvedAt` guarda la PRIMERA resolucion (el SLA no revive al reabrir), asi que un ticket reabierto y vuelto a
   * resolver se reconoce por su evento de historial: un pase a RESOLVED o CLOSED dentro de la ventana.
   */
  private async linkedTickets(now: Date): Promise<{ ticketId: string; code: string }[]> {
    const orgIds = this.config.onnixSyncOrgIds;
    if (orgIds.length === 0) return [];
    const cutoff = new Date(now.getTime() - RECENT_CLOSE_MS);
    const tickets = await this.prisma.ticket.findMany({
      where: {
        organizationId: { in: orgIds },
        OR: [
          { status: { notIn: [TicketStatus.RESOLVED, TicketStatus.CLOSED] } },
          { resolvedAt: { gt: cutoff } },
          { closedAt: { gt: cutoff } },
          {
            events: {
              some: {
                type: { in: [TicketEventType.STATUS_CHANGE, TicketEventType.KANBAN_MOVE, TicketEventType.CLOSED] },
                toValue: { in: [TicketStatus.RESOLVED, TicketStatus.CLOSED] },
                createdAt: { gt: cutoff },
              },
            },
          },
        ],
      },
      select: { id: true },
    });
    if (tickets.length === 0) return [];

    const created = await this.prisma.outboxEvent.findMany({
      where: {
        aggregateId: { in: tickets.map((t) => t.id) },
        eventType: 'TICKET_CREATED',
        status: 'synced',
        externalId: { not: null },
      },
      orderBy: { createdAt: 'asc' },
      select: { aggregateId: true, externalId: true },
    });
    // Un code por ticket: el de la primera creacion, como `OutboxService.getCreatedExternalId`.
    const codes = new Map<string, string>();
    for (const row of created) {
      if (row.externalId && !codes.has(row.aggregateId)) codes.set(row.aggregateId, row.externalId);
    }
    return [...codes].map(([ticketId, code]) => ({ ticketId, code }));
  }

  private async importTicket(
    ticketId: string,
    code: string,
    now: Date,
    counts: ImportCounts,
    traceId: string,
  ): Promise<void> {
    // OSD PRIMERO, despues las filas en vuelo y recien ahi los reclamos (mismo criterio que `findUnclaimedComment`,
    // #51 FIX 2): lo que Zentik postee mientras se lee OSD ya figura en vuelo o reclamado cuando se mira la base.
    // OSDN-R16: la lista completa o nada; al tope de paginas lanza y el ticket cuenta como fallido.
    const remote = await this.onnix.listComments(code, traceId, { complete: true });
    const internal = remote.filter((c) => c.is_internal === true); // OSDN-R6
    counts.skippedPublic += remote.length - internal.length;
    if (internal.length === 0) return;

    // Una fila pendiente o en vuelo puede haber llegado a OSD sin quedar reclamada todavia (un timeout ambiguo
    // que se reintenta): su nota se veria ajena. El ticket espera al proximo ciclo (OSDN-R9).
    // Este chequeo va ANTES que los reclamos: una fila solo avanza (pendiente -> en vuelo -> sincronizada), asi que
    // la que el envio sincroniza despues de este chequeo ya figura en los reclamos que se leen a continuacion.
    // Al reves, una fila sincronizada entre las dos lecturas no estaba en ninguna y su nota se importaba.
    const inFlight = await this.prisma.outboxEvent.count({
      where: { aggregateId: ticketId, eventType: 'COMMENT_ADDED', status: { in: ['pending', 'in_flight'] } },
    });
    if (inFlight > 0) {
      counts.deferred += 1;
      return;
    }
    const claims = await this.outbox.getCommentClaimState(ticketId);
    // Las filas sin ancla solo importan para OSDN-R10.
    const unanchoredRows =
      claims.unanchored > 0
        ? await this.prisma.outboxEvent.findMany({
            where: {
              aggregateId: ticketId,
              eventType: 'COMMENT_ADDED',
              status: 'synced',
              OR: [{ externalId: null }, { externalId: '' }],
            },
            select: { payload: true },
          })
        : [];
    const claimed = new Set(claims.claimedIds);
    const ownSnapshots = new Set(
      unanchoredRows
        .map((r) => (r.payload as { adminNoteSnapshot?: unknown } | null)?.adminNoteSnapshot)
        .filter((s): s is string => typeof s === 'string'),
    );

    const data: Prisma.TicketEventCreateManyInput[] = [];
    for (const c of internal) {
      const text = c.comment ?? '';
      if (typeof c.id !== 'number' || text.trim() === '') continue;
      if (claimed.has(String(c.id)) || ownSnapshots.has(text.replace(AUTHOR_PREFIX, ''))) {
        counts.skippedOwn += 1; // OSDN-R9, R10
        continue;
      }
      data.push(this.toEvent(ticketId, c, text, now));
    }
    if (data.length === 0) return;

    // OSDN-R7: el unique (ticket_id, external_id) + skipDuplicates (ON CONFLICT DO NOTHING) deja una sola entrada.
    const { count } = await this.prisma.ticketEvent.createMany({ data, skipDuplicates: true });
    counts.imported += count;
    counts.duplicates += data.length - count;
  }

  /** OSDN-R5, R8: la entrada del historial, fechada cuando se escribio en OSD (hora de Paraguay). */
  private toEvent(
    ticketId: string,
    c: OnnixTicketComentario,
    text: string,
    now: Date,
  ): Prisma.TicketEventCreateManyInput {
    return {
      ticketId,
      type: TicketEventType.COMMENT_ADDED,
      source: TicketEventSource.SYSTEM,
      userId: null,
      externalId: String(c.id),
      metadata: { author: c.author ?? null, text },
      createdAt: businessWallTime(c.created_at) ?? now,
    };
  }
}

/** El error sin su mensaje: el status de OSD, o el nombre y el codigo (Prisma) del error. */
function describeError(e: unknown): string {
  if (e instanceof OnnixUpstreamError) {
    return `upstream status=${e.upstreamStatus}${e.upstreamReason ? ` reason=${e.upstreamReason}` : ''}`;
  }
  const err = e as { name?: unknown; code?: unknown } | null;
  const name = typeof err?.name === 'string' ? err.name : 'Error';
  return typeof err?.code === 'string' ? `${name} code=${err.code}` : name;
}
