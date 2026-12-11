import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  NotificationEmailService,
  TicketWaitingNoticeKind,
  ticketWaitingNotice,
} from '../notification-push/notification-email.service';
import { NotificationService } from '../notification/notification.service';
import { businessDayStart } from '../sla/sla.util';
import { TicketService } from './ticket.service';
import { leaveWaiting, loadBusinessCalendar } from './ticket-waiting';

/** Lo que el job lee de cada ticket en espera: lo justo para los días, el reclamo, el cierre y los avisos. */
const WAITING_TICKET_SELECT = {
  id: true,
  organizationId: true,
  category: true,
  title: true,
  ticketNumber: true,
  channelId: true,
  waitingSince: true,
  waitingRemindersSent: true,
  resolutionDeadline: true,
  task: { select: { id: true, status: true, projectId: true } },
} satisfies Prisma.TicketSelect;

type WaitingTicket = Prisma.TicketGetPayload<{ select: typeof WAITING_TICKET_SELECT }> & { waitingSince: Date };
type Calendar = Awaited<ReturnType<typeof loadBusinessCalendar>>;
type Outcome = 'idle' | 'reminded' | 'closed' | 'lost';

/**
 * esperando-cliente (TKWAIT-R7/R8/R9/R13/R14/R15/R18): recordatorios y cierre por
 * inactividad de los tickets que esperan al cliente.
 *
 * Cada 15 minutos lee los tickets en WAITING_CLIENT y, con el calendario de su org (horario
 * hábil + feriados, una lectura por org y corrida), cuenta los días hábiles desde
 * `waitingSince`, la espera actual (una re-entrada la reinicia, R13):
 * - día 5 → cierra por inactividad (CLOSED + CLIENT_INACTIVITY) y avisa al cliente;
 * - día 4 / día 2 → un recordatorio, si todavía no salió (R14: cada uno a lo sumo una vez;
 *   si el server estuvo caído el día 2, el día 4 sale uno solo).
 *
 * Concurrencia (Risk item 4): cada paso reclama el ticket con un `updateMany` condicionado a
 * lo leído (estado, `waitingSince` y, el recordatorio, `waitingRemindersSent`). Solo quien
 * gana envía o cierra; si la respuesta del cliente, el staff u otra corrida/instancia movió
 * el ticket en el medio, el reclamo no matchea y el ticket se saltea (R15).
 * `waitForCompletion` evita que dos corridas de este proceso se pisen; entre instancias
 * protege el reclamo.
 */
@Injectable()
export class TicketWaitingCronService {
  private readonly logger = new Logger(TicketWaitingCronService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tickets: TicketService,
    private readonly notificationEmail: NotificationEmailService,
    private readonly notifications: NotificationService,
  ) {}

  // CronExpression no trae "cada 15 minutos".
  @Cron('0 */15 * * * *', { name: 'ticket-waiting', waitForCompletion: true })
  async checkWaitingTickets(): Promise<void> {
    const now = new Date();
    const waiting = (await this.prisma.ticket.findMany({
      where: { status: 'WAITING_CLIENT', waitingSince: { not: null } },
      select: WAITING_TICKET_SELECT,
    })) as WaitingTicket[];
    if (waiting.length === 0) return;

    const calendars = new Map<string, Calendar>();
    const count: Record<Outcome | 'failed', number> = { idle: 0, reminded: 0, closed: 0, lost: 0, failed: 0 };
    for (const ticket of waiting) {
      try {
        let calendar = calendars.get(ticket.organizationId);
        if (!calendar) {
          calendar = await loadBusinessCalendar(this.prisma, ticket.organizationId);
          calendars.set(ticket.organizationId, calendar);
        }
        count[await this.processTicket(ticket, calendar, now)]++;
      } catch (err) {
        // Un ticket que falla no frena la corrida: el próximo tick lo reintenta.
        count.failed++;
        this.logger.error(`Ticket ${ticket.id}: ${(err as Error)?.message ?? err}`);
      }
    }

    this.logger.log(
      `Waiting check: ${waiting.length} read, ${count.reminded} reminders, ${count.closed} closed, ` +
        `${count.lost} claims lost, ${count.failed} failed`,
    );
  }

  private async processTicket(ticket: WaitingTicket, calendar: Calendar, now: Date): Promise<Outcome> {
    const { bhConfig, holidays } = calendar;
    // Sin días hábiles businessDayStart devuelve la entrada: el ticket se cerraría en 15 min.
    if (bhConfig && bhConfig.days.length === 0) {
      this.logger.warn(`Ticket ${ticket.id}: la org ${ticket.organizationId} no tiene días hábiles, se saltea`);
      return 'idle';
    }
    const dayStart = (n: number) => businessDayStart(ticket.waitingSince, n, bhConfig, holidays);

    const closesOn = dayStart(5);
    if (now >= closesOn) return this.closeForInactivity(ticket, now);

    const target = now >= dayStart(4) ? 2 : now >= dayStart(2) ? 1 : 0;
    if (ticket.waitingRemindersSent >= target) return 'idle';
    return this.remind(ticket, target, closesOn);
  }

  /** R7/R14: reclama el recordatorio `target` y, si gana, manda UNO solo. */
  private async remind(ticket: WaitingTicket, target: number, closesOn: Date): Promise<Outcome> {
    const { count } = await this.prisma.ticket.updateMany({
      where: {
        id: ticket.id,
        status: 'WAITING_CLIENT',
        waitingSince: ticket.waitingSince,
        waitingRemindersSent: ticket.waitingRemindersSent,
      },
      data: { waitingRemindersSent: target },
    });
    if (count === 0) {
      this.logger.log(`Reclamo de recordatorio perdido: ticket ${ticket.id}`);
      return 'lost';
    }
    await this.notifyClients(ticket, 'reminder', closesOn);
    return 'reminded';
  }

  /**
   * R8/R15/R18: reclama el cierre y corre el mismo núcleo que closeTicket, como SYSTEM.
   * `resolvedAt` no se escribe: cerrar por inactividad no es resolver. Después del commit
   * avisa al cliente (R9) y recién entonces emite ticket.closed/ticket.updated, con los
   * avisados en `notifiedUserIds` para que el aviso genérico no los duplique.
   */
  private async closeForInactivity(ticket: WaitingTicket, now: Date): Promise<Outcome> {
    const afterCommit = await this.prisma.$transaction(async (tx) => {
      const waitExit = await leaveWaiting(tx, ticket, now);
      const { count } = await tx.ticket.updateMany({
        where: { id: ticket.id, status: 'WAITING_CLIENT', waitingSince: ticket.waitingSince },
        data: {
          status: 'CLOSED',
          closeReason: 'CLIENT_INACTIVITY',
          closedAt: now,
          closedByUserId: null,
          ...waitExit,
        },
      });
      if (count === 0) return null;
      return this.tickets.closeCoreTx(tx, ticket, {
        previousStatus: 'WAITING_CLIENT',
        reason: 'CLIENT_INACTIVITY',
        source: 'SYSTEM',
        userId: null,
        eventType: 'STATUS_CHANGE',
      });
    });
    if (!afterCommit) {
      this.logger.log(`Reclamo de cierre perdido: ticket ${ticket.id}`);
      return 'lost';
    }

    const notifiedUserIds = await this.notifyClients(ticket, 'closed');
    afterCommit({ notifiedUserIds });
    this.logger.log(`Ticket ${ticket.id} cerrado por inactividad del cliente`);
    return 'closed';
  }

  /**
   * Manda el aviso a cada destinatario cliente: los miembros del chat del ticket que
   * `sendTicketWaitingToClient` reconoce como cliente (el mismo filtro que el mail de
   * respuesta del chat). Mail y notificación in-app, sin mirar preferencias. Nunca lanza:
   * un aviso fallido no deshace el reclamo. Devuelve a quién se avisó.
   */
  private async notifyClients(
    ticket: WaitingTicket,
    kind: TicketWaitingNoticeKind,
    closesOn?: Date,
  ): Promise<string[]> {
    const notified: string[] = [];
    try {
      const members = ticket.channelId
        ? await this.prisma.channelMember.findMany({
            where: { channelId: ticket.channelId },
            select: { userId: true },
          })
        : [];
      const { title, body } = ticketWaitingNotice({
        kind,
        ticketNumber: ticket.ticketNumber,
        ticketTitle: ticket.title,
        closesOn,
      });
      for (const { userId } of members) {
        try {
          const isClient = await this.notificationEmail.sendTicketWaitingToClient({
            recipientUserId: userId,
            kind,
            ticketNumber: ticket.ticketNumber,
            ticketTitle: ticket.title,
            ticketId: ticket.id,
            ...(closesOn && { closesOn }),
          });
          if (!isClient) continue;
          notified.push(userId);
          await this.notifications.create({
            userId,
            type: 'TICKET_UPDATED',
            title,
            body,
            metadata: {
              ticketId: ticket.id,
              status: kind === 'closed' ? 'CLOSED' : 'WAITING_CLIENT',
              waitingNotice: kind,
            },
          });
        } catch (err) {
          this.logger.warn(`Aviso ${kind} del ticket ${ticket.id} a ${userId} falló: ${(err as Error)?.message ?? err}`);
        }
      }
    } catch (err) {
      this.logger.warn(`Avisos ${kind} del ticket ${ticket.id} fallaron: ${(err as Error)?.message ?? err}`);
    }
    if (notified.length === 0) {
      this.logger.warn(`Ticket ${ticket.id}: ningún destinatario cliente para el aviso ${kind}`);
    }
    return notified;
  }
}
