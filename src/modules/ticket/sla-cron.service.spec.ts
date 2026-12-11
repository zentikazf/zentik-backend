import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SlaCronService } from './sla-cron.service';
import { PrismaService } from '../../database/prisma.service';
import { TicketEventsService } from './ticket-events.service';

/**
 * Feature #43 R2.2 + R1b.6 — congela la semántica del cron respecto a los
 * estados que este feature cambia:
 *  - un ticket con `resolvedAt` seteado (rechazo RESOLVED→IN_PROGRESS conserva el
 *    valor) NUNCA entra a la query de breach de resolución → el reloj no revive;
 *  - `CLOSED` (cancelado) no aparece en NINGÚN filtro del cron.
 *
 * Si alguien "arregla" el cron sacando `resolvedAt: null` o metiendo CLOSED,
 * estos tests revientan.
 */
describe('SlaCronService — filtros de estado (#43 R2.2 / R1b.6)', () => {
  let service: SlaCronService;
  let prisma: DeepMockProxy<PrismaService>;
  let eventEmitter: DeepMockProxy<EventEmitter2>;
  let events: DeepMockProxy<TicketEventsService>;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    eventEmitter = mockDeep<EventEmitter2>();
    events = mockDeep<TicketEventsService>();
    prisma.ticket.findMany.mockResolvedValue([] as never);
    service = new SlaCronService(prisma, eventEmitter, events);
  });

  it('la query de breach de resolución filtra resolvedAt:null y NO incluye CLOSED', async () => {
    await service.checkSlaBreaches();

    const wheres = prisma.ticket.findMany.mock.calls.map((c) => c[0].where as Record<string, any>);
    const resolutionQuery = wheres.find((w) => 'resolutionDeadline' in w && 'resolvedAt' in w);
    expect(resolutionQuery).toBeDefined();
    // El rechazo conserva resolvedAt → con resolvedAt no-null queda fuera de esta query.
    expect(resolutionQuery!.resolvedAt).toBeNull();
    // Un cancelado (CLOSED) nunca se marca como breach.
    expect(resolutionQuery!.status.in).not.toContain('CLOSED');
  });

  it('NINGUNA query del cron incluye CLOSED en su filtro de estado', async () => {
    await service.checkSlaBreaches();

    for (const call of prisma.ticket.findMany.mock.calls) {
      const where = call[0].where as Record<string, any>;
      const statusFilter = where.status;
      const values = statusFilter?.in ?? (statusFilter ? [statusFilter] : []);
      expect(values).not.toContain('CLOSED');
    }
  });
});

/**
 * esperando-cliente: the cron does not change (its filters already leave WAITING_CLIENT out).
 * These tests run the cron against an in-memory set of tickets: `findMany` applies the real
 * `where` of each query, so the tests see what the cron marks, not the shape of its queries.
 */
describe('SlaCronService — waiting on the client (TKWAIT)', () => {
  let service: SlaCronService;
  let prisma: DeepMockProxy<PrismaService>;
  let eventEmitter: DeepMockProxy<EventEmitter2>;
  let events: DeepMockProxy<TicketEventsService>;

  const NOW = new Date('2026-06-17T13:00:00Z');
  const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);
  const minutesAhead = (m: number) => new Date(NOW.getTime() + m * 60_000);

  type Row = Record<string, unknown>;

  /** The subset of Prisma's `where` the cron uses: equality, `lt`, `in` and `not`. */
  function matches(row: Row, where: Record<string, unknown>): boolean {
    return Object.entries(where).every(([field, cond]) => {
      const value = row[field];
      if (cond === null || typeof cond !== 'object') return value === cond;
      const filter = cond as { lt?: Date; in?: unknown[]; not?: unknown };
      if (filter.lt) return value instanceof Date && value < filter.lt;
      if (filter.in) return filter.in.includes(value);
      if ('not' in filter) return value !== filter.not;
      throw new Error(`filter not supported by the test double: ${field}`);
    });
  }

  function ticket(id: string, status: string, extra: Row = {}): Row {
    return {
      id,
      status,
      title: `Ticket ${id}`,
      organizationId: 'org-1',
      projectId: 'p1',
      clientId: 'c1',
      createdAt: minutesAgo(600),
      firstResponseAt: null,
      resolvedAt: null,
      responseDeadline: minutesAhead(600),
      resolutionDeadline: minutesAhead(6000),
      slaResponseBreached: false,
      slaResolutionBreached: false,
      ...extra,
    };
  }

  function runWith(rows: Row[]) {
    prisma.ticket.findMany.mockImplementation(((args: { where: Record<string, unknown> }) =>
      Promise.resolve(rows.filter((r) => matches(r, args.where)))) as never);
    return service.checkSlaBreaches();
  }

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW);
    prisma = mockDeep<PrismaService>();
    eventEmitter = mockDeep<EventEmitter2>();
    events = mockDeep<TicketEventsService>();
    prisma.$transaction.mockImplementation((async (cb: (tx: unknown) => Promise<unknown>) => cb(prisma)) as never);
    prisma.ticketEvent.findFirst.mockResolvedValue(null as never);
    service = new SlaCronService(prisma, eventEmitter, events);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('[TKWAIT-R4] a WAITING_CLIENT ticket keeps its breach flags and gets no warning, even past its deadlines', async () => {
    await runWith([
      // Both deadlines passed while waiting, with no first response on record.
      ticket('waiting-late', 'WAITING_CLIENT', {
        responseDeadline: minutesAgo(60),
        resolutionDeadline: minutesAgo(30),
      }),
      // At 85% of its response window: an OPEN ticket here gets the warning.
      ticket('waiting-85', 'WAITING_CLIENT', {
        createdAt: minutesAgo(85),
        responseDeadline: minutesAhead(15),
      }),
    ]);

    expect(prisma.ticket.updateMany).not.toHaveBeenCalled();
    expect(events.writeEventTx).not.toHaveBeenCalled();
    expect(events.writeEvent).not.toHaveBeenCalled();
    expect(eventEmitter.emit).not.toHaveBeenCalled();
  });

  it('[TKWAIT-R19] OPEN and IN_PROGRESS tickets still get their breaches and the 80% warning', async () => {
    await runWith([
      ticket('open-late', 'OPEN', { responseDeadline: minutesAgo(60) }),
      ticket('progress-late', 'IN_PROGRESS', {
        firstResponseAt: minutesAgo(500),
        responseDeadline: minutesAgo(400),
        resolutionDeadline: minutesAgo(30),
      }),
      ticket('open-85', 'OPEN', { createdAt: minutesAgo(85), responseDeadline: minutesAhead(15) }),
    ]);

    expect(prisma.ticket.updateMany.mock.calls.map((c) => c[0])).toEqual([
      { where: { id: { in: ['open-late'] } }, data: { slaResponseBreached: true } },
      { where: { id: { in: ['progress-late'] } }, data: { slaResolutionBreached: true } },
    ]);
    expect(events.writeEventTx.mock.calls.map((c) => [c[1].ticketId, c[1].type])).toEqual([
      ['open-late', 'SLA_BREACH_RESPONSE'],
      ['progress-late', 'SLA_BREACH_RESOLUTION'],
    ]);
    expect(events.writeEvent).toHaveBeenCalledWith({
      ticketId: 'open-85',
      type: 'SLA_WARNING',
      source: 'SYSTEM',
      metadata: { detectedAt: NOW.toISOString(), progress: 85 },
    });
    expect(eventEmitter.emit.mock.calls.map((c) => [c[0], (c[1] as Row).ticketId, (c[1] as Row).type])).toEqual([
      ['sla.breached', 'open-late', 'response'],
      ['sla.breached', 'progress-late', 'resolution'],
      ['sla.warning', 'open-85', 'response'],
    ]);
  });
});
