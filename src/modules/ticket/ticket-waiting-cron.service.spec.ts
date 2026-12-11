import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AppConfigService } from '../../config/app.config';
import { OutboxService } from '../sync/outbox.service';
import { TaskHoursGuardService } from '../task/task-hours-guard.service';
import { SlaResolverService } from '../sla/sla-resolver.service';
import { NotificationEmailService } from '../notification-push/notification-email.service';
import { NotificationService } from '../notification/notification.service';
import { TicketClassificationGuardService } from './ticket-classification-guard.service';
import { TicketEventsService } from './ticket-events.service';
import { TicketService } from './ticket.service';
import { TicketWaitingCronService } from './ticket-waiting-cron.service';
import { CloseReasonDto } from './dto/close-ticket.dto';

/**
 * esperando-cliente (T7): the job that reminds the client and closes a ticket for client
 * inactivity.
 *
 * The job runs against a real TicketService (its dependencies mocked), so the shared close
 * core is exercised end to end. Prisma is mocked: no test touches a database.
 *
 * Dates are June 2026 in Asunción (UTC-3), default calendar (08:30-17:30, Monday to Friday).
 * The spec example: a wait entered Monday 10:00 gets its reminders on Wednesday and Friday at
 * 08:30 and closes the next Monday at 08:30.
 */
describe('TicketWaitingCronService — reminders and inactivity close (TKWAIT)', () => {
  let job: TicketWaitingCronService;
  let tickets: TicketService;
  let prisma: DeepMockProxy<PrismaService>;
  let eventEmitter: DeepMockProxy<EventEmitter2>;
  let events: DeepMockProxy<TicketEventsService>;
  let outbox: DeepMockProxy<OutboxService>;
  let notificationEmail: DeepMockProxy<NotificationEmailService>;
  let notifications: DeepMockProxy<NotificationService>;
  let lastTx: DeepMockProxy<Prisma.TransactionClient> | undefined;
  let holidayRows: { date: Date }[];
  let closeClaimCount: number;

  const ORG = 'org-1';
  const TICKET = 'ticket-1';
  const TASK = 'task-1';
  const CHANNEL = 'channel-1';
  const CLIENT_USER = 'client-user-1';
  const STAFF_USER = 'staff-1';
  const NUMBER = '20260615-001';

  const WAIT_START = new Date('2026-06-15T13:00:00Z'); // Monday 10:00
  const DAY2 = new Date('2026-06-17T11:30:00Z'); // Wednesday 08:30
  const DAY4 = new Date('2026-06-19T11:30:00Z'); // Friday 08:30
  const DAY5 = new Date('2026-06-22T11:30:00Z'); // next Monday 08:30
  const MINUTE = 60_000;

  const REMINDER_TITLE = 'Tu ticket #20260615-001 espera tu respuesta';
  const REMINDER_BODY =
    'Necesitamos tu respuesta para seguir con "No puedo entrar". Si no respondés, lo cerramos el 22/06/2026 a las 08:30.';
  const CLOSED_TITLE = 'Cerramos tu ticket #20260615-001 por falta de respuesta';
  const CLOSED_BODY = 'Si todavía necesitás ayuda, abrí un nuevo ticket desde el portal.';

  /** A WAITING_CLIENT ticket as the job reads it. */
  function waitingTicket(extra: Record<string, unknown> = {}) {
    return {
      id: TICKET,
      organizationId: ORG,
      category: 'SUPPORT_REQUEST',
      title: 'No puedo entrar',
      ticketNumber: NUMBER,
      channelId: CHANNEL,
      waitingSince: WAIT_START,
      waitingRemindersSent: 0,
      resolutionDeadline: null,
      task: { id: TASK, status: 'IN_PROGRESS', projectId: 'p1' },
      ...extra,
    };
  }

  async function runAt(now: Date, ...rows: Array<Record<string, unknown>>) {
    jest.useFakeTimers().setSystemTime(now);
    prisma.ticket.findMany.mockResolvedValue((rows.length ? rows : [waitingTicket()]) as never);
    await job.checkWaitingTickets();
  }

  /** The names of the domain events emitted, in order. */
  function emitted() {
    return eventEmitter.emit.mock.calls.map((c) => c[0]);
  }

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    eventEmitter = mockDeep<EventEmitter2>();
    events = mockDeep<TicketEventsService>();
    outbox = mockDeep<OutboxService>();
    notificationEmail = mockDeep<NotificationEmailService>();
    notifications = mockDeep<NotificationService>();
    const config = mockDeep<AppConfigService>() as DeepMockProxy<AppConfigService> & {
      slaCascadeEnabled: boolean;
    };
    config.slaCascadeEnabled = false;
    const classificationGuard = mockDeep<TicketClassificationGuardService>();
    classificationGuard.isGatedStatus.mockImplementation((s?: string | null) => s === 'RESOLVED');
    classificationGuard.isClassified.mockResolvedValue(true);
    outbox.enqueueTx.mockResolvedValue(true);
    holidayRows = [];
    closeClaimCount = 1;
    lastTx = undefined;

    tickets = new TicketService(
      prisma,
      eventEmitter,
      events,
      config,
      outbox,
      mockDeep<TaskHoursGuardService>(),
      mockDeep<SlaResolverService>(),
      classificationGuard,
    );
    job = new TicketWaitingCronService(prisma, tickets, notificationEmail, notifications);

    // The organization keeps the default calendar; holidays come from `holidayRows`.
    prisma.businessHoursConfig.findUnique.mockResolvedValue(null as never);
    prisma.holiday.findMany.mockImplementation((() => Promise.resolve(holidayRows)) as never);
    prisma.ticket.updateMany.mockResolvedValue({ count: 1 } as never);
    prisma.channelMember.findMany.mockResolvedValue([
      { userId: CLIENT_USER },
      { userId: STAFF_USER },
    ] as never);
    // Only the client member is a client recipient (resolveRecipientContext, kind 'client').
    notificationEmail.sendTicketWaitingToClient.mockImplementation(async (p) => p.recipientUserId === CLIENT_USER);

    prisma.$transaction.mockImplementation(async (cb: unknown) => {
      const tx = mockDeep<Prisma.TransactionClient>();
      tx.businessHoursConfig.findUnique.mockResolvedValue(null as never);
      tx.holiday.findMany.mockImplementation((() => Promise.resolve(holidayRows)) as never);
      tx.ticket.updateMany.mockImplementation((() => Promise.resolve({ count: closeClaimCount })) as never);
      tx.ticket.update.mockResolvedValue({ id: TICKET } as never);
      lastTx = tx;
      return (cb as (t: Prisma.TransactionClient) => Promise<unknown>)(tx);
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  // ── Reminders ───────────────────────────────────────────────────────────────

  it('[TKWAIT-R7] before business day 2 starts the job claims nothing and sends nothing', async () => {
    await runAt(new Date(DAY2.getTime() - MINUTE));

    expect(prisma.ticket.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'WAITING_CLIENT', waitingSince: { not: null } } }),
    );
    expect(prisma.ticket.updateMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(notificationEmail.sendTicketWaitingToClient).not.toHaveBeenCalled();
    expect(notifications.create).not.toHaveBeenCalled();
  });

  it('[TKWAIT-R7] when business day 2 starts the job claims reminder 1 and sends it to each client recipient', async () => {
    await runAt(DAY2);

    expect(prisma.ticket.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.ticket.updateMany).toHaveBeenCalledWith({
      where: { id: TICKET, status: 'WAITING_CLIENT', waitingSince: WAIT_START, waitingRemindersSent: 0 },
      data: { waitingRemindersSent: 1 },
    });
    expect(prisma.channelMember.findMany).toHaveBeenCalledWith({
      where: { channelId: CHANNEL },
      select: { userId: true },
    });
    // Every member goes through the client filter; the reminder carries the day-5 start.
    for (const recipientUserId of [CLIENT_USER, STAFF_USER]) {
      expect(notificationEmail.sendTicketWaitingToClient).toHaveBeenCalledWith({
        recipientUserId,
        kind: 'reminder',
        ticketNumber: NUMBER,
        ticketTitle: 'No puedo entrar',
        ticketId: TICKET,
        closesOn: DAY5,
      });
    }
    expect(notifications.create).toHaveBeenCalledTimes(1);
    expect(notifications.create).toHaveBeenCalledWith({
      userId: CLIENT_USER,
      type: 'TICKET_UPDATED',
      title: REMINDER_TITLE,
      body: REMINDER_BODY,
      metadata: { ticketId: TICKET, status: 'WAITING_CLIENT', waitingNotice: 'reminder' },
    });
    // A reminder changes no status: no transaction, no domain event.
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(eventEmitter.emit).not.toHaveBeenCalled();
  });

  it('[TKWAIT-R7] when business day 4 starts the job claims and sends reminder 2', async () => {
    await runAt(DAY4, waitingTicket({ waitingRemindersSent: 1 }));

    expect(prisma.ticket.updateMany).toHaveBeenCalledWith({
      where: { id: TICKET, status: 'WAITING_CLIENT', waitingSince: WAIT_START, waitingRemindersSent: 1 },
      data: { waitingRemindersSent: 2 },
    });
    expect(notifications.create).toHaveBeenCalledTimes(1);
    expect(notifications.create.mock.calls[0][0]).toMatchObject({ userId: CLIENT_USER, title: REMINDER_TITLE });
  });

  it('[TKWAIT-R14] after downtime from day 0 to day 4 the job sends one reminder only', async () => {
    await runAt(new Date(DAY4.getTime() + 60 * MINUTE));

    expect(prisma.ticket.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.ticket.updateMany).toHaveBeenCalledWith({
      where: { id: TICKET, status: 'WAITING_CLIENT', waitingSince: WAIT_START, waitingRemindersSent: 0 },
      data: { waitingRemindersSent: 2 },
    });
    // One send per member (the client filter runs once per member) and one in-app notice.
    expect(notificationEmail.sendTicketWaitingToClient).toHaveBeenCalledTimes(2);
    expect(notifications.create).toHaveBeenCalledTimes(1);
  });

  it('[TKWAIT-R14] a reminder already sent is not sent again on the next run', async () => {
    await runAt(new Date(DAY2.getTime() + 15 * MINUTE), waitingTicket({ waitingRemindersSent: 1 }));

    expect(prisma.ticket.updateMany).not.toHaveBeenCalled();
    expect(notificationEmail.sendTicketWaitingToClient).not.toHaveBeenCalled();
    expect(notifications.create).not.toHaveBeenCalled();
  });

  it('[TKWAIT-R15] a lost reminder claim sends nothing', async () => {
    prisma.ticket.updateMany.mockResolvedValue({ count: 0 } as never);
    await runAt(DAY2);

    expect(prisma.ticket.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.channelMember.findMany).not.toHaveBeenCalled();
    expect(notificationEmail.sendTicketWaitingToClient).not.toHaveBeenCalled();
    expect(notifications.create).not.toHaveBeenCalled();
  });

  it('[TKWAIT-R7] a holiday inside the wait moves the reminder day', async () => {
    holidayRows = [{ date: new Date('2026-06-17T00:00:00Z') }]; // Wednesday 17

    await runAt(DAY2);
    expect(prisma.ticket.updateMany).not.toHaveBeenCalled();

    await runAt(new Date('2026-06-18T11:30:00Z')); // Thursday 08:30
    expect(prisma.ticket.updateMany).toHaveBeenCalledWith({
      where: { id: TICKET, status: 'WAITING_CLIENT', waitingSince: WAIT_START, waitingRemindersSent: 0 },
      data: { waitingRemindersSent: 1 },
    });
    // The reminder announces the close one business day later too (Tuesday 23).
    expect(notifications.create.mock.calls[0][0].body).toContain('23/06/2026 a las 08:30');
  });

  it('[TKWAIT-R13] a ticket that entered the wait again counts its days from the new entry', async () => {
    const reentry = new Date('2026-06-18T13:00:00Z'); // Thursday 10:00
    const row = waitingTicket({ waitingSince: reentry, waitingRemindersSent: 0 });

    // Day 4 and day 5 of the first wait: only day 1 and day 2 of the new one.
    await runAt(DAY4, row);
    expect(prisma.ticket.updateMany).not.toHaveBeenCalled();

    await runAt(DAY5, row);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.ticket.updateMany).toHaveBeenCalledWith({
      where: { id: TICKET, status: 'WAITING_CLIENT', waitingSince: reentry, waitingRemindersSent: 0 },
      data: { waitingRemindersSent: 1 },
    });
  });

  it('[TKWAIT-R7] the job loads each organization calendar once per run', async () => {
    await runAt(
      new Date(DAY2.getTime() - MINUTE),
      waitingTicket(),
      waitingTicket({ id: 'ticket-2' }),
      waitingTicket({ id: 'ticket-3', organizationId: 'org-2' }),
    );

    expect(prisma.businessHoursConfig.findUnique).toHaveBeenCalledTimes(2);
    expect(prisma.holiday.findMany).toHaveBeenCalledTimes(2);
  });

  // ── Inactivity close ────────────────────────────────────────────────────────

  it('[TKWAIT-R8] when business day 5 starts the job claims the ticket and closes it for client inactivity', async () => {
    // Deadline Thursday 18 17:00. The wait ran 2610 business minutes (Mon 10:00 → next Mon 08:30),
    // so leaveWaiting moves the deadline to Thursday 25 15:30.
    await runAt(DAY5, waitingTicket({ resolutionDeadline: new Date('2026-06-18T20:00:00Z') }));

    expect(lastTx!.ticket.updateMany).toHaveBeenCalledTimes(1);
    expect(lastTx!.ticket.updateMany).toHaveBeenCalledWith({
      where: { id: TICKET, status: 'WAITING_CLIENT', waitingSince: WAIT_START },
      data: {
        status: 'CLOSED',
        closeReason: 'CLIENT_INACTIVITY',
        closedAt: DAY5,
        closedByUserId: null,
        waitingSince: null,
        resolutionDeadline: new Date('2026-06-25T18:30:00Z'),
      },
    });
    // resolvedAt is never written: a close for inactivity is not a resolution.
    expect(lastTx!.ticket.updateMany.mock.calls[0][0]!.data).not.toHaveProperty('resolvedAt');
    expect(lastTx!.ticket.update).not.toHaveBeenCalled();
    // No reminder is claimed in the run that closes.
    expect(prisma.ticket.updateMany).not.toHaveBeenCalled();
  });

  it('[TKWAIT-R18] the inactivity close runs the closeTicket steps as SYSTEM and emits ticket.closed and ticket.updated', async () => {
    await runAt(DAY5);

    expect(events.writeEventTx).toHaveBeenCalledTimes(1);
    expect(events.writeEventTx).toHaveBeenCalledWith(lastTx, {
      ticketId: TICKET,
      type: 'STATUS_CHANGE',
      fromValue: 'WAITING_CLIENT',
      toValue: 'CLOSED',
      source: 'SYSTEM',
      userId: null,
      metadata: { reason: 'CLIENT_INACTIVITY' },
    });
    expect(outbox.enqueueTx).toHaveBeenCalledWith(lastTx, {
      eventType: 'STATUS_CHANGED',
      aggregateId: TICKET,
      organizationId: ORG,
      payload: { ticketId: TICKET },
    });
    expect(outbox.notifyEnqueued).toHaveBeenCalledTimes(1);
    expect(lastTx!.task.update).toHaveBeenCalledWith({ where: { id: TASK }, data: { status: 'CANCELLED' } });

    expect(emitted()).toEqual(['task.updated', 'ticket.closed', 'ticket.updated']);
    expect(eventEmitter.emit).toHaveBeenCalledWith('task.updated', {
      taskId: TASK,
      status: 'CANCELLED',
      projectId: 'p1',
      reason: 'ticket_cancelled',
      organizationId: ORG,
    });
    expect(eventEmitter.emit).toHaveBeenCalledWith('ticket.closed', {
      type: 'ticket.closed',
      entity: 'ticket',
      entityId: TICKET,
      organizationId: ORG,
      userId: undefined,
      data: undefined,
      oldData: undefined,
      ticketId: TICKET,
      reason: 'CLIENT_INACTIVITY',
      previousStatus: 'WAITING_CLIENT',
    });
    expect(eventEmitter.emit).toHaveBeenCalledWith('ticket.updated', {
      type: 'ticket.updated',
      entity: 'ticket',
      entityId: TICKET,
      organizationId: ORG,
      userId: undefined,
      data: undefined,
      oldData: undefined,
      ticketId: TICKET,
      previousStatus: 'WAITING_CLIENT',
      status: 'CLOSED',
      metadata: { fromTicketUpdate: true, closed: true, notifiedUserIds: [CLIENT_USER] },
    });
  });

  it('[TKWAIT-R18] a non-support ticket closed for inactivity queues nothing for Onnix', async () => {
    await runAt(DAY5, waitingTicket({ category: 'NEW_DEVELOPMENT' }));

    expect(outbox.enqueueTx).not.toHaveBeenCalled();
    expect(outbox.notifyEnqueued).not.toHaveBeenCalled();
    expect(emitted()).toEqual(['task.updated', 'ticket.closed', 'ticket.updated']);
  });

  it('[TKWAIT-R9] the inactivity close sends each client recipient the close notice, and the generic notice skips them', async () => {
    await runAt(DAY5);

    for (const recipientUserId of [CLIENT_USER, STAFF_USER]) {
      expect(notificationEmail.sendTicketWaitingToClient).toHaveBeenCalledWith({
        recipientUserId,
        kind: 'closed',
        ticketNumber: NUMBER,
        ticketTitle: 'No puedo entrar',
        ticketId: TICKET,
      });
    }
    expect(notifications.create).toHaveBeenCalledTimes(1);
    expect(notifications.create).toHaveBeenCalledWith({
      userId: CLIENT_USER,
      type: 'TICKET_UPDATED',
      title: CLOSED_TITLE,
      body: CLOSED_BODY,
      metadata: { ticketId: TICKET, status: 'CLOSED', waitingNotice: 'closed' },
    });
    // notification.listener drops these users from the generic "Ticket actualizado" notice.
    const updated = eventEmitter.emit.mock.calls.find((c) => c[0] === 'ticket.updated')![1];
    expect(updated.metadata.notifiedUserIds).toEqual([CLIENT_USER]);
  });

  it('[TKWAIT-R15] a lost close claim writes nothing else, emits nothing and sends nothing', async () => {
    closeClaimCount = 0;
    await runAt(DAY5);

    expect(lastTx!.ticket.updateMany).toHaveBeenCalledTimes(1);
    expect(events.writeEventTx).not.toHaveBeenCalled();
    expect(outbox.enqueueTx).not.toHaveBeenCalled();
    expect(outbox.notifyEnqueued).not.toHaveBeenCalled();
    expect(lastTx!.task.update).not.toHaveBeenCalled();
    expect(eventEmitter.emit).not.toHaveBeenCalled();
    expect(notificationEmail.sendTicketWaitingToClient).not.toHaveBeenCalled();
    expect(notifications.create).not.toHaveBeenCalled();
  });

  it('[TKWAIT-R15] one failing ticket does not stop the run for the others', async () => {
    prisma.ticket.updateMany
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValueOnce({ count: 1 } as never);
    await runAt(DAY2, waitingTicket(), waitingTicket({ id: 'ticket-2' }));

    expect(prisma.ticket.updateMany).toHaveBeenCalledTimes(2);
    expect(notifications.create).toHaveBeenCalledTimes(1);
    expect(notifications.create.mock.calls[0][0].metadata).toMatchObject({ ticketId: 'ticket-2' });
  });

  // ── The shared close core: closeTicket (staff) is unchanged ─────────────────

  it('[TKWAIT-R8] preserve: closeTicket (staff) keeps every effect after the close core is shared', async () => {
    const now = new Date('2026-06-16T15:00:00Z');
    jest.useFakeTimers().setSystemTime(now);
    prisma.ticket.findUnique.mockResolvedValue({
      id: TICKET,
      status: 'IN_PROGRESS',
      organizationId: ORG,
      category: 'SUPPORT_REQUEST',
      firstResponseAt: null,
      resolvedAt: null,
      waitingSince: null,
      resolutionDeadline: null,
      task: { id: TASK, status: 'IN_PROGRESS', projectId: 'p1' },
    } as never);

    await tickets.closeTicket(TICKET, { reason: CloseReasonDto.DUPLICATE, note: 'Duplicado del #123' }, STAFF_USER);

    expect(lastTx!.ticket.update).toHaveBeenCalledWith({
      where: { id: TICKET },
      data: {
        status: 'CLOSED',
        closeReason: 'DUPLICATE',
        closeNote: 'Duplicado del #123',
        closedAt: now,
        closedByUserId: STAFF_USER,
      },
    });
    expect(events.writeEventTx.mock.calls).toEqual([
      [
        lastTx,
        {
          ticketId: TICKET,
          type: 'CLOSED',
          fromValue: 'IN_PROGRESS',
          toValue: 'CLOSED',
          source: 'TICKET',
          userId: STAFF_USER,
          metadata: { reason: 'DUPLICATE', note: 'Duplicado del #123' },
        },
      ],
    ]);
    expect(outbox.enqueueTx.mock.calls).toEqual([
      [lastTx, { eventType: 'STATUS_CHANGED', aggregateId: TICKET, organizationId: ORG, payload: { ticketId: TICKET } }],
    ]);
    expect(outbox.notifyEnqueued).toHaveBeenCalledTimes(1);
    expect(lastTx!.task.update.mock.calls).toEqual([[{ where: { id: TASK }, data: { status: 'CANCELLED' } }]]);
    expect(eventEmitter.emit.mock.calls).toEqual([
      [
        'task.updated',
        { taskId: TASK, status: 'CANCELLED', projectId: 'p1', reason: 'ticket_cancelled', organizationId: ORG },
      ],
      [
        'ticket.closed',
        {
          type: 'ticket.closed',
          entity: 'ticket',
          entityId: TICKET,
          organizationId: ORG,
          userId: STAFF_USER,
          data: undefined,
          oldData: undefined,
          ticketId: TICKET,
          reason: 'DUPLICATE',
          previousStatus: 'IN_PROGRESS',
        },
      ],
      [
        'ticket.updated',
        {
          type: 'ticket.updated',
          entity: 'ticket',
          entityId: TICKET,
          organizationId: ORG,
          userId: STAFF_USER,
          data: undefined,
          oldData: undefined,
          ticketId: TICKET,
          previousStatus: 'IN_PROGRESS',
          status: 'CLOSED',
          metadata: { fromTicketUpdate: true, closed: true },
        },
      ],
    ]);
  });
});
