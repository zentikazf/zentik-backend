import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { TicketService } from './ticket.service';
import { PrismaService } from '../../database/prisma.service';
import { TicketEventsService } from './ticket-events.service';
import { AppConfigService } from '../../config/app.config';
import { OutboxService } from '../sync/outbox.service';
import { TaskHoursGuardService } from '../task/task-hours-guard.service';
import { SlaResolverService } from '../sla/sla-resolver.service';
import { TicketClassificationGuardService } from './ticket-classification-guard.service';
import { CloseReasonDto, CloseTicketDto } from './dto/close-ticket.dto';
import { calculateBusinessDeadline } from '../sla/sla.util';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateTicketDto } from './dto/update-ticket.dto';

/**
 * esperando-cliente (T5): staff enters and leaves WAITING_CLIENT ("Esperando al cliente").
 *
 * Entering saves the start of the wait (and the first response, from Abierto). Every exit
 * (ticket detail, cancel, kanban) moves the resolution deadline later by the business minutes
 * spent waiting. Prisma is mocked: no test touches a database.
 *
 * Dates are June 2026 in Asunción (UTC-3): Monday the 15th at 10:00 is 2026-06-15T13:00Z.
 */
describe('TicketService — waiting on the client (TKWAIT)', () => {
  let service: TicketService;
  let prisma: DeepMockProxy<PrismaService>;
  let eventEmitter: DeepMockProxy<EventEmitter2>;
  let events: DeepMockProxy<TicketEventsService>;
  let config: DeepMockProxy<AppConfigService> & { slaCascadeEnabled: boolean };
  let outbox: DeepMockProxy<OutboxService>;
  let hoursGuard: DeepMockProxy<TaskHoursGuardService>;
  let classificationGuard: DeepMockProxy<TicketClassificationGuardService>;
  let lastTx: DeepMockProxy<Prisma.TransactionClient>;
  let holidayRows: { date: Date }[];

  const ORG = 'org-1';
  const TICKET = 'ticket-1';
  const TASK = 'task-1';
  const USER = 'user-staff-1';

  const EARLIER = new Date('2026-06-12T12:00:00Z');
  const WAIT_START = new Date('2026-06-15T13:00:00Z'); // Monday 10:00
  const WAIT_END = new Date('2026-06-17T13:00:00Z'); // Wednesday 10:00
  const DEADLINE = new Date('2026-06-18T20:00:00Z'); // Thursday 17:00

  /** The `data` of the single ticket write. */
  function updateData() {
    expect(lastTx.ticket.update).toHaveBeenCalledTimes(1);
    return lastTx.ticket.update.mock.calls[0][0].data;
  }

  /** Timeline events of one type, as they were written. */
  function written(type: string) {
    return events.writeEventTx.mock.calls.map((c) => c[1]).filter((input) => input.type === type);
  }

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    eventEmitter = mockDeep<EventEmitter2>();
    events = mockDeep<TicketEventsService>();
    config = mockDeep<AppConfigService>() as DeepMockProxy<AppConfigService> & {
      slaCascadeEnabled: boolean;
    };
    outbox = mockDeep<OutboxService>();
    hoursGuard = mockDeep<TaskHoursGuardService>();
    classificationGuard = mockDeep<TicketClassificationGuardService>();
    classificationGuard.isGatedStatus.mockImplementation((s?: string | null) => s === 'RESOLVED');
    classificationGuard.isClassified.mockResolvedValue(true);
    hoursGuard.isGatedStatus.mockImplementation((s?: string | null) => s === 'IN_REVIEW' || s === 'DONE');
    config.slaCascadeEnabled = false;
    outbox.enqueueTx.mockResolvedValue(true);
    holidayRows = [];

    service = new TicketService(
      prisma,
      eventEmitter,
      events,
      config,
      outbox,
      hoursGuard,
      mockDeep<SlaResolverService>(),
      classificationGuard,
    );

    prisma.$transaction.mockImplementation(async (cb: unknown) => {
      const tx = mockDeep<Prisma.TransactionClient>();
      const updated = { id: TICKET, project: { id: 'p1', name: 'P' }, client: { id: 'c1', name: 'C' }, task: null };
      tx.ticket.update.mockResolvedValue(updated as never);
      tx.ticket.findUniqueOrThrow.mockResolvedValue(updated as never);
      tx.task.findUnique.mockResolvedValue(null as never);
      // The organization keeps the default calendar (08:30-17:30, Monday to Friday, Asunción).
      tx.businessHoursConfig.findUnique.mockResolvedValue(null as never);
      tx.holiday.findMany.mockImplementation((() => Promise.resolve(holidayRows)) as never);
      lastTx = tx;
      return (cb as (t: Prisma.TransactionClient) => Promise<unknown>)(tx);
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  /** The ticket as `updateTicket` / `closeTicket` read it (full row + task). */
  function stubTicket(status: string, extra: Record<string, unknown> = {}) {
    prisma.ticket.findUnique.mockResolvedValue({
      id: TICKET,
      status,
      organizationId: ORG,
      category: 'SUPPORT_REQUEST',
      adminNotes: null,
      firstResponseAt: null,
      resolvedAt: null,
      responseDeadline: null,
      resolutionDeadline: null,
      slaResponseBreached: false,
      slaResolutionBreached: false,
      waitingSince: null,
      waitingRemindersSent: 0,
      channelId: null,
      task: null,
      ...extra,
    } as never);
  }

  /** The ticket as `syncTicketFromTaskMove` reads it. */
  function stubKanbanTicket(status: string, extra: Record<string, unknown> = {}) {
    prisma.ticket.findFirst.mockResolvedValue({
      id: TICKET,
      status,
      organizationId: ORG,
      category: 'SUPPORT_REQUEST',
      firstResponseAt: null,
      resolvedAt: null,
      resolutionDeadline: null,
      waitingSince: null,
      ...extra,
    } as never);
  }

  // ── Entering the wait ──────────────────────────────────────────────────────

  it.each(['OPEN', 'IN_PROGRESS'] as const)(
    '[TKWAIT-R1] [TKWAIT-R13] staff moves a %s ticket to WAITING_CLIENT: saves the status and starts a fresh wait',
    async (from) => {
      jest.useFakeTimers().setSystemTime(WAIT_START);
      // A previous wait left 2 reminders sent: the new wait counts from zero.
      stubTicket(from, { firstResponseAt: EARLIER, waitingRemindersSent: 2 });

      await service.updateTicket(TICKET, { status: 'WAITING_CLIENT' } as never, USER);

      expect(updateData()).toEqual({ status: 'WAITING_CLIENT', waitingSince: WAIT_START, waitingRemindersSent: 0 });
      expect(written('STATUS_CHANGE')).toEqual([
        { ticketId: TICKET, type: 'STATUS_CHANGE', fromValue: from, toValue: 'WAITING_CLIENT', source: 'TICKET', userId: USER },
      ]);
      expect(written('FIRST_RESPONSE')).toEqual([]);
      expect(eventEmitter.emit).toHaveBeenCalledWith(
        'ticket.updated',
        expect.objectContaining({ ticketId: TICKET, previousStatus: from, status: 'WAITING_CLIENT' }),
      );
    },
  );

  it.each(['RESOLVED', 'CLOSED'] as const)(
    '[TKWAIT-R2] WAITING_CLIENT requested from %s is rejected with the forbidden-transition error',
    async (from) => {
      stubTicket(from);

      const attempt = service.updateTicket(TICKET, { status: 'WAITING_CLIENT' } as never, USER);

      await expect(attempt).rejects.toMatchObject({
        message: `Transicion invalida: ${from} → WAITING_CLIENT`,
        code: 'INVALID_STATUS_TRANSITION',
        statusCode: 400,
        details: { from, to: 'WAITING_CLIENT' },
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(outbox.enqueueTx).not.toHaveBeenCalled();
    },
  );

  it('[TKWAIT-R3] OPEN -> WAITING_CLIENT records the first response only when there is none', async () => {
    jest.useFakeTimers().setSystemTime(WAIT_START);
    stubTicket('OPEN');

    await service.updateTicket(TICKET, { status: 'WAITING_CLIENT' } as never, USER);

    expect(updateData()).toEqual({
      status: 'WAITING_CLIENT',
      waitingSince: WAIT_START,
      waitingRemindersSent: 0,
      firstResponseAt: WAIT_START,
    });
    expect(written('FIRST_RESPONSE')).toEqual([
      { ticketId: TICKET, type: 'FIRST_RESPONSE', source: 'TICKET', userId: USER },
    ]);

    // Already answered: the first response stays as it was.
    events.writeEventTx.mockClear();
    stubTicket('OPEN', { firstResponseAt: EARLIER });
    await service.updateTicket(TICKET, { status: 'WAITING_CLIENT' } as never, USER);
    expect(updateData()).not.toHaveProperty('firstResponseAt');
    expect(written('FIRST_RESPONSE')).toEqual([]);
  });

  it('[TKWAIT-R17] a staff change to WAITING_CLIENT queues STATUS_CHANGED for Onnix in the same transaction', async () => {
    stubTicket('IN_PROGRESS', { firstResponseAt: EARLIER });

    await service.updateTicket(TICKET, { status: 'WAITING_CLIENT' } as never, USER);

    expect(outbox.enqueueTx).toHaveBeenCalledTimes(1);
    expect(outbox.enqueueTx).toHaveBeenCalledWith(lastTx, {
      eventType: 'STATUS_CHANGED',
      aggregateId: TICKET,
      organizationId: ORG,
      payload: { ticketId: TICKET },
    });
    expect(outbox.notifyEnqueued).toHaveBeenCalledTimes(1);
  });

  // ── Leaving the wait ───────────────────────────────────────────────────────

  it.each(['IN_PROGRESS', 'RESOLVED'] as const)(
    '[TKWAIT-R5] leaving WAITING_CLIENT for %s moves the resolution deadline later by the business minutes waited',
    async (to) => {
      jest.useFakeTimers().setSystemTime(WAIT_END);
      stubTicket('WAITING_CLIENT', {
        firstResponseAt: EARLIER,
        waitingSince: WAIT_START,
        resolutionDeadline: DEADLINE,
        slaResponseBreached: true,
        slaResolutionBreached: true,
      });

      await service.updateTicket(TICKET, { status: to } as never, USER);

      // Monday 10:00 -> Wednesday 10:00 is 2 business days of 9 hours: 1080 minutes.
      const moved = calculateBusinessDeadline(DEADLINE, 1080);
      expect(moved).toEqual(new Date('2026-06-22T20:00:00Z')); // next Monday 17:00
      const data = updateData();
      expect(data).toMatchObject({ status: to, waitingSince: null, resolutionDeadline: moved });
      // An SLA breached before the wait stays breached.
      expect(data).not.toHaveProperty('slaResponseBreached');
      expect(data).not.toHaveProperty('slaResolutionBreached');
      // The calendar is the ticket organization's.
      expect(lastTx.businessHoursConfig.findUnique).toHaveBeenCalledWith({ where: { organizationId: ORG } });
      expect(lastTx.holiday.findMany).toHaveBeenCalledWith({ where: { organizationId: ORG }, select: { date: true } });
    },
  );

  it("[TKWAIT-R5] the organization's holidays do not count as time waited", async () => {
    jest.useFakeTimers().setSystemTime(WAIT_END);
    const tuesday = new Date('2026-06-16T00:00:00Z');
    holidayRows = [{ date: tuesday }];
    stubTicket('WAITING_CLIENT', { firstResponseAt: EARLIER, waitingSince: WAIT_START, resolutionDeadline: DEADLINE });

    await service.updateTicket(TICKET, { status: 'IN_PROGRESS' } as never, USER);

    // Monday 10:00-17:30 (450) + Wednesday 08:30-10:00 (90) = 540 minutes.
    expect(updateData()).toMatchObject({
      waitingSince: null,
      resolutionDeadline: calculateBusinessDeadline(DEADLINE, 540, undefined, [tuesday]),
    });
  });

  it('[TKWAIT-R5] a wait with no business minutes leaves the resolution deadline as it was', async () => {
    // Friday 18:00 -> Saturday 12:00: outside business hours. The deadline sits at
    // Thursday 17:30, the close of the day, which a 0-minute shift would push to Friday 08:30.
    jest.useFakeTimers().setSystemTime(new Date('2026-06-20T15:00:00Z'));
    stubTicket('WAITING_CLIENT', {
      firstResponseAt: EARLIER,
      waitingSince: new Date('2026-06-19T21:00:00Z'),
      resolutionDeadline: new Date('2026-06-18T20:30:00Z'),
    });

    await service.updateTicket(TICKET, { status: 'IN_PROGRESS' } as never, USER);

    const data = updateData();
    expect(data).toMatchObject({ status: 'IN_PROGRESS', waitingSince: null });
    expect(data).not.toHaveProperty('resolutionDeadline');
  });

  it('[TKWAIT-R5] cancelling a waiting ticket also ends the wait and moves the deadline', async () => {
    jest.useFakeTimers().setSystemTime(WAIT_END);
    stubTicket('WAITING_CLIENT', { firstResponseAt: EARLIER, waitingSince: WAIT_START, resolutionDeadline: DEADLINE });
    const dto: CloseTicketDto = { reason: CloseReasonDto.OTHER, note: 'El cliente lo resolvio por su cuenta' };

    await service.closeTicket(TICKET, dto, USER);

    expect(updateData()).toEqual({
      status: 'CLOSED',
      closeReason: 'OTHER',
      closeNote: dto.note,
      closedAt: WAIT_END,
      closedByUserId: USER,
      waitingSince: null,
      resolutionDeadline: calculateBusinessDeadline(DEADLINE, 1080),
    });
    expect(written('CLOSED')).toEqual([
      expect.objectContaining({ fromValue: 'WAITING_CLIENT', toValue: 'CLOSED', source: 'TICKET', userId: USER }),
    ]);
  });

  it('[TKWAIT-R5] a kanban move to DONE resolves a waiting ticket and moves its deadline', async () => {
    jest.useFakeTimers().setSystemTime(WAIT_END);
    stubKanbanTicket('WAITING_CLIENT', {
      firstResponseAt: EARLIER,
      waitingSince: WAIT_START,
      resolutionDeadline: DEADLINE,
    });

    await service.syncTicketFromTaskMove(TASK, 'DONE', USER);

    expect(updateData()).toEqual({
      status: 'RESOLVED',
      resolvedAt: WAIT_END,
      waitingSince: null,
      resolutionDeadline: calculateBusinessDeadline(DEADLINE, 1080),
    });
    expect(written('KANBAN_MOVE')).toEqual([
      expect.objectContaining({ fromValue: 'WAITING_CLIENT', toValue: 'RESOLVED', source: 'KANBAN' }),
    ]);
  });

  it('[TKWAIT-R17] a kanban move out of WAITING_CLIENT queues STATUS_CHANGED for Onnix in the same transaction', async () => {
    jest.useFakeTimers().setSystemTime(WAIT_END);
    stubKanbanTicket('WAITING_CLIENT', {
      firstResponseAt: EARLIER,
      waitingSince: WAIT_START,
      resolutionDeadline: DEADLINE,
    });

    await service.syncTicketFromTaskMove(TASK, 'DONE', USER);

    expect(prisma.ticket.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ select: expect.objectContaining({ category: true }) }),
    );
    expect(outbox.enqueueTx.mock.calls).toEqual([
      [lastTx, { eventType: 'STATUS_CHANGED', aggregateId: TICKET, organizationId: ORG, payload: { ticketId: TICKET } }],
    ]);
    expect(outbox.notifyEnqueued).toHaveBeenCalledTimes(1);
  });

  it('[TKWAIT-R17] a kanban move out of WAITING_CLIENT of a ticket outside the Onnix scope queues nothing', async () => {
    jest.useFakeTimers().setSystemTime(WAIT_END);
    stubKanbanTicket('WAITING_CLIENT', {
      category: 'NEW_DEVELOPMENT',
      firstResponseAt: EARLIER,
      waitingSince: WAIT_START,
      resolutionDeadline: DEADLINE,
    });

    await service.syncTicketFromTaskMove(TASK, 'DONE', USER);

    expect(updateData()).toMatchObject({ status: 'RESOLVED', waitingSince: null });
    expect(outbox.enqueueTx).not.toHaveBeenCalled();
    expect(outbox.notifyEnqueued).not.toHaveBeenCalled();
  });

  it("[TKWAIT-R1] reordering a waiting ticket's card in the In progress column keeps the wait", async () => {
    // The board emits task.moved with newStatus IN_PROGRESS on every move, a reorder
    // included. A waiting ticket's task already sits in IN_PROGRESS, so that is no exit.
    jest.useFakeTimers().setSystemTime(WAIT_END);
    stubKanbanTicket('WAITING_CLIENT', {
      firstResponseAt: EARLIER,
      waitingSince: WAIT_START,
      resolutionDeadline: DEADLINE,
    });

    await expect(service.syncTicketFromTaskMove(TASK, 'IN_PROGRESS', USER)).resolves.toBeNull();

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  // ── Paths that existed before the wait keep their behavior ─────────────────

  it('preserve: updateTicket OPEN -> IN_PROGRESS writes what it wrote before, without wait fields', async () => {
    jest.useFakeTimers().setSystemTime(WAIT_START);
    stubTicket('OPEN');

    await service.updateTicket(TICKET, { status: 'IN_PROGRESS' } as never, USER);

    expect(updateData()).toEqual({ status: 'IN_PROGRESS', firstResponseAt: WAIT_START });
    expect(written('FIRST_RESPONSE')).toHaveLength(1);
    expect(lastTx.holiday.findMany).not.toHaveBeenCalled();
  });

  it('preserve: closeTicket of an IN_PROGRESS ticket writes what it wrote before', async () => {
    jest.useFakeTimers().setSystemTime(WAIT_END);
    stubTicket('IN_PROGRESS', { firstResponseAt: EARLIER, resolutionDeadline: DEADLINE });
    const dto: CloseTicketDto = { reason: CloseReasonDto.DUPLICATE, note: 'Duplicado' };

    await service.closeTicket(TICKET, dto, USER);

    expect(updateData()).toEqual({
      status: 'CLOSED',
      closeReason: 'DUPLICATE',
      closeNote: 'Duplicado',
      closedAt: WAIT_END,
      closedByUserId: USER,
    });
    expect(lastTx.holiday.findMany).not.toHaveBeenCalled();
  });

  it('preserve: a kanban move of an OPEN ticket to IN_PROGRESS writes what it wrote before', async () => {
    jest.useFakeTimers().setSystemTime(WAIT_START);
    stubKanbanTicket('OPEN', { resolutionDeadline: DEADLINE });

    await service.syncTicketFromTaskMove(TASK, 'IN_PROGRESS', USER);

    expect(updateData()).toEqual({ status: 'IN_PROGRESS', firstResponseAt: WAIT_START });
    expect(lastTx.holiday.findMany).not.toHaveBeenCalled();
    expect(outbox.enqueueTx).not.toHaveBeenCalled();
    expect(outbox.notifyEnqueued).not.toHaveBeenCalled();
  });
});

describe('PATCH /tickets/:ticketId body (TKWAIT)', () => {
  it('[TKWAIT-R1] accepts WAITING_CLIENT as the new status', async () => {
    const errors = await validate(plainToInstance(UpdateTicketDto, { status: 'WAITING_CLIENT' }));
    expect(errors).toEqual([]);
  });
});
