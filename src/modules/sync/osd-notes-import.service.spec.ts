import { Logger } from '@nestjs/common';
import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { TicketEventSource, TicketEventType, TicketStatus } from '@prisma/client';
import { OsdNotesImportService } from './osd-notes-import.service';
import { PrismaService } from '../../database/prisma.service';
import { AppConfigService } from '../../config/app.config';
import { OutboxService } from './outbox.service';
import { OnnixClientService } from './onnix-client.service';
import { OnnixUpstreamError } from './errors';
import { OnnixTicketComentario } from './types/onnix.types';

type WritableConfig = { -readonly [K in keyof AppConfigService]: AppConfigService[K] };

/**
 * Importacion de notas internas de OSD (spec osd-notas-entrantes, OSDN-R2..R12, R15).
 *
 * Prisma, OutboxService y el cliente de OSD MOCKEADOS: nunca DB ni HTTP real.
 */
describe('OsdNotesImportService', () => {
  const NOW = new Date('2026-12-16T15:00:00.000Z');
  const DAY_MS = 24 * 60 * 60 * 1000;
  const TRACE = 'trace-notes';
  const TEXT = 'Ada: el cliente confirmo por telefono que el error sigue';

  let service: OsdNotesImportService;
  let prisma: DeepMockProxy<PrismaService>;
  let config: DeepMockProxy<AppConfigService> & WritableConfig;
  let outbox: DeepMockProxy<OutboxService>;
  let onnix: DeepMockProxy<OnnixClientService>;
  let info: jest.SpyInstance;
  let warn: jest.SpyInstance;

  /** Tickets vinculados a OSD que devuelve la DB: ticketId → code de OSD. */
  let linked: Record<string, string>;
  /** Filas COMMENT_ADDED no reclamadas que devuelve la DB (pendientes o sin ancla). */
  let openCommentRows: { status: string; payload: unknown }[];

  const note = (over: Partial<OnnixTicketComentario> = {}): OnnixTicketComentario => ({
    id: 901,
    comment: TEXT,
    is_internal: true,
    author: 'Ada',
    created_at: '2026-12-16 10:30:00',
    ...over,
  });

  /** Filas que recibio `createMany` en la llamada n (0-based). */
  const written = (n = 0) =>
    (prisma.ticketEvent.createMany.mock.calls[n][0] as { data: Record<string, unknown>[] }).data;
  const infoLine = () => String(info.mock.calls.find((c) => String(c[0]).includes('onnix-notes-import'))?.[0]);

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    config = mockDeep<AppConfigService>() as DeepMockProxy<AppConfigService> & WritableConfig;
    outbox = mockDeep<OutboxService>();
    onnix = mockDeep<OnnixClientService>();
    config.onnixSyncOrgIds = ['org-1'];
    service = new OsdNotesImportService(prisma, config, outbox, onnix);
    info = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    linked = { 'tk-a': 'TK-100' };
    openCommentRows = [];
    prisma.ticket.findMany.mockImplementation((async () =>
      Object.keys(linked).map((id) => ({ id }))) as never);
    prisma.outboxEvent.findMany.mockImplementation((async (args: {
      where: { eventType: string; aggregateId: unknown };
    }) => {
      if (args.where.eventType === 'TICKET_CREATED') {
        return Object.entries(linked).map(([aggregateId, externalId]) => ({
          aggregateId,
          externalId,
        }));
      }
      return openCommentRows.filter((r) => r.status === 'synced');
    }) as never);
    prisma.outboxEvent.count.mockImplementation((async () =>
      openCommentRows.filter((r) => r.status !== 'synced').length) as never);
    outbox.getCommentClaimState.mockResolvedValue({ claimedIds: [], unanchored: 0 });
    onnix.listComments.mockResolvedValue([note()]);
    prisma.ticketEvent.createMany.mockImplementation((async (args: { data: unknown[] }) => ({
      count: args.data.length,
    })) as never);
  });

  afterEach(() => jest.restoreAllMocks());

  describe('que tickets se leen', () => {
    it('[OSDN-R2] pide los comentarios de cada ticket vinculado a OSD de las orgs de ONNIX_SYNC_ORG_IDS que no esta resuelto ni cerrado', async () => {
      linked = { 'tk-a': 'TK-100', 'tk-b': 'TK-200' };

      await service.importAll(TRACE, NOW);

      const where = prisma.ticket.findMany.mock.calls[0][0]!.where!;
      expect(where.organizationId).toEqual({ in: ['org-1'] });
      expect(where.OR).toContainEqual({
        status: { notIn: [TicketStatus.RESOLVED, TicketStatus.CLOSED] },
      });
      const codeQuery = prisma.outboxEvent.findMany.mock.calls[0][0]!.where!;
      expect(codeQuery).toMatchObject({
        aggregateId: { in: ['tk-a', 'tk-b'] },
        eventType: 'TICKET_CREATED',
        status: 'synced',
        externalId: { not: null },
      });
      expect(onnix.listComments).toHaveBeenCalledTimes(2);
      expect(onnix.listComments).toHaveBeenCalledWith('TK-100', TRACE, { complete: true });
      expect(onnix.listComments).toHaveBeenCalledWith('TK-200', TRACE, { complete: true });
    });

    it('[OSDN-R16] pide la lista completa de comentarios: si OSD tiene mas paginas que el tope, el ticket falla en vez de decidir con una parte', async () => {
      onnix.listComments.mockRejectedValue(new OnnixUpstreamError(200, 'list-comments-page-cap'));

      const counts = await service.importAll(TRACE, NOW);

      expect(onnix.listComments).toHaveBeenCalledWith('TK-100', TRACE, { complete: true });
      expect(prisma.ticketEvent.createMany).not.toHaveBeenCalled();
      expect(counts.failed).toBe(1);
    });

    it('[OSDN-R2] un ticket sin TICKET_CREATED sincronizado no tiene code de OSD: no se le pide nada', async () => {
      prisma.ticket.findMany.mockResolvedValue([{ id: 'tk-a' }, { id: 'tk-sin-osd' }] as never);

      await service.importAll(TRACE, NOW);

      expect(onnix.listComments).toHaveBeenCalledTimes(1);
      expect(onnix.listComments).toHaveBeenCalledWith('TK-100', TRACE, { complete: true });
    });

    it('[OSDN-R3] incluye los resueltos o cerrados hace menos de 7 dias', async () => {
      await service.importAll(TRACE, NOW);

      const cutoff = new Date(NOW.getTime() - 7 * DAY_MS);
      const where = prisma.ticket.findMany.mock.calls[0][0]!.where!;
      expect(where.OR).toContainEqual({ resolvedAt: { gt: cutoff } });
      expect(where.OR).toContainEqual({ closedAt: { gt: cutoff } });
    });

    it('[OSDN-R3] incluye un ticket que se volvio a resolver o cerrar hace menos de 7 dias, aunque su resolvedAt sea de la primera resolucion', async () => {
      await service.importAll(TRACE, NOW);

      const cutoff = new Date(NOW.getTime() - 7 * DAY_MS);
      const where = prisma.ticket.findMany.mock.calls[0][0]!.where!;
      expect(where.OR).toContainEqual({
        events: {
          some: {
            type: { in: [TicketEventType.STATUS_CHANGE, TicketEventType.KANBAN_MOVE, TicketEventType.CLOSED] },
            toValue: { in: [TicketStatus.RESOLVED, TicketStatus.CLOSED] },
            createdAt: { gt: cutoff },
          },
        },
      });
    });

    it('[OSDN-R4] los resueltos o cerrados hace 7 dias o mas quedan fuera: el corte es estricto y no hay otra condicion', async () => {
      await service.importAll(TRACE, NOW);

      const where = prisma.ticket.findMany.mock.calls[0][0]!.where!;
      // Exactamente cuatro caminos de entrada: abierto, resuelto reciente, cerrado reciente, y resuelto o cerrado
      // otra vez hace poco (su resolvedAt guarda la primera resolucion).
      expect(where.OR).toHaveLength(4);
      const cutoff = new Date(NOW.getTime() - 7 * DAY_MS);
      for (const clause of where.OR as Record<string, unknown>[]) {
        if ('resolvedAt' in clause) expect(clause.resolvedAt).toEqual({ gt: cutoff });
        if ('closedAt' in clause) expect(clause.closedAt).toEqual({ gt: cutoff });
        if ('events' in clause) {
          expect((clause.events as { some: { createdAt: unknown } }).some.createdAt).toEqual({ gt: cutoff });
        }
      }
    });

    it('sin orgs en ONNIX_SYNC_ORG_IDS no consulta nada', async () => {
      config.onnixSyncOrgIds = [];

      await service.importAll(TRACE, NOW);

      expect(prisma.ticket.findMany).not.toHaveBeenCalled();
      expect(onnix.listComments).not.toHaveBeenCalled();
    });
  });

  describe('que notas se importan', () => {
    it('[OSDN-R5] una nota interna nueva entra como COMMENT_ADDED de SYSTEM, sin usuario, con id, autor, texto y la fecha de OSD en hora de Paraguay', async () => {
      await service.importAll(TRACE, NOW);

      expect(prisma.ticketEvent.createMany).toHaveBeenCalledWith({
        data: [
          {
            ticketId: 'tk-a',
            type: TicketEventType.COMMENT_ADDED,
            source: TicketEventSource.SYSTEM,
            userId: null,
            externalId: '901',
            metadata: { author: 'Ada', text: TEXT },
            // 10:30 en Asuncion (UTC-3) = 13:30Z.
            createdAt: new Date('2026-12-16T13:30:00.000Z'),
          },
        ],
        skipDuplicates: true,
      });
    });

    it('[OSDN-R5] sin fecha de OSD o con una ilegible, usa la hora de la importacion', async () => {
      onnix.listComments.mockResolvedValue([
        note({ id: 1, created_at: undefined }),
        note({ id: 2, created_at: 'ayer a la tarde' }),
      ]);

      await service.importAll(TRACE, NOW);

      expect(written().map((r) => r.createdAt)).toEqual([NOW, NOW]);
    });

    it('[OSDN-R6] un comentario publico (is_internal: false) no se importa', async () => {
      onnix.listComments.mockResolvedValue([
        note({ id: 1, is_internal: false }),
        note({ id: 2 }),
      ]);

      await service.importAll(TRACE, NOW);

      expect(written().map((r) => r.externalId)).toEqual(['2']);
      expect(infoLine()).toContain('skippedPublic=1');
    });

    it('[OSDN-R7] la misma nota no se duplica: el insert saltea lo que ya esta y lo cuenta como duplicado', async () => {
      prisma.ticketEvent.createMany.mockResolvedValue({ count: 0 } as never);

      await service.importAll(TRACE, NOW);

      expect(prisma.ticketEvent.createMany.mock.calls[0][0]).toMatchObject({ skipDuplicates: true });
      expect(infoLine()).toContain('imported=0');
      expect(infoLine()).toContain('duplicates=1');
    });

    it('[OSDN-R8] las notas viejas tambien entran, con su fecha original', async () => {
      onnix.listComments.mockResolvedValue([note({ id: 7, created_at: '2025-03-02 08:15:00' })]);

      await service.importAll(TRACE, NOW);

      expect(written()[0].createdAt).toEqual(new Date('2025-03-02T11:15:00.000Z'));
    });

    it('[OSDN-R9] una nota cuyo id de OSD ya reclamo una fila COMMENT_ADDED sincronizada es de Zentik: no se importa', async () => {
      outbox.getCommentClaimState.mockResolvedValue({ claimedIds: ['901'], unanchored: 0 });
      onnix.listComments.mockResolvedValue([note({ id: 901 }), note({ id: 902 })]);

      await service.importAll(TRACE, NOW);

      expect(written().map((r) => r.externalId)).toEqual(['902']);
      expect(infoLine()).toContain('skippedOwn=1');
    });

    it('[OSDN-R9] lee OSD antes que los reclamos: una nota que Zentik posteo durante la lectura ya figura como reclamada', async () => {
      await service.importAll(TRACE, NOW);

      expect(onnix.listComments.mock.invocationCallOrder[0]).toBeLessThan(
        outbox.getCommentClaimState.mock.invocationCallOrder[0],
      );
    });

    it('[OSDN-R9] mira las filas pendientes o en vuelo antes que los reclamos', async () => {
      await service.importAll(TRACE, NOW);

      expect(prisma.outboxEvent.count.mock.invocationCallOrder[0]).toBeLessThan(
        outbox.getCommentClaimState.mock.invocationCallOrder[0],
      );
    });

    it('[OSDN-R9] una fila que el envio marca sincronizada entre las dos lecturas no hace importar la nota de Zentik', async () => {
      // La fila de la nota 901 esta en vuelo; el envio la marca sincronizada (externalId 901) justo despues de la
      // primera lectura de la base. Con los reclamos leidos primero, la nota quedaba ajena y se importaba para siempre.
      let synced = false;
      const read = () => {
        const was = synced;
        synced = true;
        return was;
      };
      onnix.listComments.mockResolvedValue([note({ id: 901 })]);
      outbox.getCommentClaimState.mockImplementation(async () => ({
        claimedIds: read() ? ['901'] : [],
        unanchored: 0,
      }));
      prisma.outboxEvent.count.mockImplementation((async () => (read() ? 0 : 1)) as never);
      prisma.outboxEvent.findMany.mockImplementation((async (args: { where: { eventType: string } }) => {
        if (args.where.eventType === 'TICKET_CREATED') return [{ aggregateId: 'tk-a', externalId: 'TK-100' }];
        return read() ? [] : [{ status: 'in_flight', payload: null }];
      }) as never);

      await service.importAll(TRACE, NOW);

      expect(prisma.ticketEvent.createMany).not.toHaveBeenCalled();
      expect(infoLine()).toContain('deferred=1');
    });

    it('[OSDN-R9] con una fila COMMENT_ADDED pendiente o en vuelo el ticket se deja para el proximo ciclo', async () => {
      openCommentRows = [{ status: 'pending', payload: { adminNoteSnapshot: 'otra cosa' } }];

      await service.importAll(TRACE, NOW);

      expect(prisma.ticketEvent.createMany).not.toHaveBeenCalled();
      expect(infoLine()).toContain('deferred=1');
    });

    it('[OSDN-R10] con filas sin ancla, una nota igual a su snapshot sin el prefijo "[Nombre] " es de Zentik: no se importa', async () => {
      outbox.getCommentClaimState.mockResolvedValue({ claimedIds: [], unanchored: 1 });
      openCommentRows = [{ status: 'synced', payload: { adminNoteSnapshot: 'Revisar logs del lunes' } }];
      onnix.listComments.mockResolvedValue([
        note({ id: 1, comment: '[Carlos Farias] Revisar logs del lunes' }),
        note({ id: 2, comment: '[Carlos Farias] Otra nota escrita en OSD' }),
      ]);

      await service.importAll(TRACE, NOW);

      expect(written().map((r) => r.externalId)).toEqual(['2']);
      expect(infoLine()).toContain('skippedOwn=1');
    });

    it('[OSDN-R10] sin filas sin ancla no se comparan textos: una nota igual a una vieja se importa', async () => {
      onnix.listComments.mockResolvedValue([note({ id: 1, comment: '[Ana] Revisar logs del lunes' })]);

      await service.importAll(TRACE, NOW);

      expect(written().map((r) => r.externalId)).toEqual(['1']);
      // Solo la consulta de los codigos (TICKET_CREATED): la de filas sin ancla no se hace.
      expect(prisma.outboxEvent.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.outboxEvent.findMany.mock.calls[0][0]!.where).toMatchObject({ eventType: 'TICKET_CREATED' });
    });

    it('una nota sin texto no se importa', async () => {
      onnix.listComments.mockResolvedValue([note({ id: 1, comment: '   ' }), note({ id: 2, comment: undefined })]);

      await service.importAll(TRACE, NOW);

      expect(prisma.ticketEvent.createMany).not.toHaveBeenCalled();
    });

    it('[OSDN-R11] [OSDN-R12] importar no encola nada a OSD ni toca el ticket', async () => {
      await service.importAll(TRACE, NOW);

      expect(prisma.ticketEvent.createMany).toHaveBeenCalledTimes(1);
      expect(outbox.enqueueTx).not.toHaveBeenCalled();
      expect(prisma.outboxEvent.create).not.toHaveBeenCalled();
      expect(prisma.outboxEvent.createMany).not.toHaveBeenCalled();
      expect(prisma.ticket.update).not.toHaveBeenCalled();
      expect(prisma.ticket.updateMany).not.toHaveBeenCalled();
      expect(prisma.notification.create).not.toHaveBeenCalled();
      expect(prisma.notification.createMany).not.toHaveBeenCalled();
    });
  });

  describe('fallas y log', () => {
    it('[OSDN-R15] si OSD falla para un ticket, loggea el ticket y el error sin textos y sigue con el siguiente', async () => {
      linked = { 'tk-a': 'TK-100', 'tk-b': 'TK-200' };
      onnix.listComments.mockImplementation(async (code: string) => {
        if (code === 'TK-100') throw new OnnixUpstreamError(504, 'list-comments');
        return [note({ id: 5 })];
      });

      await service.importAll(TRACE, NOW);

      expect(written().map((r) => r.ticketId)).toEqual(['tk-b']);
      const msg = String(warn.mock.calls[0][0]);
      expect(msg).toContain('ticketId=tk-a');
      expect(msg).toContain('504');
      expect(msg).toContain(TRACE);
      expect(msg).not.toContain(TEXT);
      expect(infoLine()).toContain('failed=1');
    });

    it('[OSDN-R15] un error de la DB al escribir tampoco corta el ciclo ni loggea el texto', async () => {
      linked = { 'tk-a': 'TK-100', 'tk-b': 'TK-200' };
      prisma.ticketEvent.createMany
        .mockRejectedValueOnce(Object.assign(new Error(`Invalid invocation data: ${TEXT}`), { code: 'P2000' }))
        .mockResolvedValueOnce({ count: 1 } as never);

      await service.importAll(TRACE, NOW);

      expect(prisma.ticketEvent.createMany).toHaveBeenCalledTimes(2);
      const msg = String(warn.mock.calls[0][0]);
      expect(msg).toContain('ticketId=tk-a');
      expect(msg).toContain('P2000');
      expect(msg).not.toContain(TEXT);
    });

    it('una linea INFO por ciclo con los conteos y sin textos', async () => {
      await service.importAll(TRACE, NOW);

      const line = infoLine();
      expect(line).toMatch(
        /^onnix-notes-import tickets=1 imported=1 skippedPublic=0 skippedOwn=0 duplicates=0 deferred=0 failed=0 ms=\d+ traceId=trace-notes$/,
      );
      expect(line).not.toContain(TEXT);
    });
  });
});
