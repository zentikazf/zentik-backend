import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { ClientService } from '../client.service';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { EmailInvitationService } from '../../../infrastructure/email/email-invitation.service';
import { OnboardingService } from '../../auth/onboarding/onboarding.service';
import { OutboxService } from '../../sync/outbox.service';
import { mockClientBilling } from './client-billing-rollup.mock';

/**
 * Feature #43 R3/R4 — cierre honesto al deshabilitar el cliente y restauración
 * total al reactivarlo.
 *
 * Prisma MOCKEADO — no toca DB. Cubre: (R3) el cierre por ticket que NO pisa
 * adminNotes y deja el TicketEvent con fromValue real + metadata CLIENT_DISABLED;
 * (R4) la restauración al estado natural via ese fromValue, que NO toca
 * cancelaciones manuales ni CLOSED históricos y es idempotente.
 */
describe('ClientService.changeStatus — cierre honesto + restauración (#43)', () => {
  let service: ClientService;
  let prisma: DeepMockProxy<PrismaService>;
  let audit: DeepMockProxy<AuditService>;
  let email: DeepMockProxy<EmailInvitationService>;
  let onboarding: DeepMockProxy<OnboardingService>;
  let lastTx: DeepMockProxy<Prisma.TransactionClient>;

  const ORG = 'org-1';
  const CLIENT = 'client-1';
  const ACTOR = 'user-admin-1';

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    audit = mockDeep<AuditService>();
    email = mockDeep<EmailInvitationService>();
    onboarding = mockDeep<OnboardingService>();
    // #80 R5.9: changeStatus avisa los tickets cerrados o restaurados (ver client-status-live-events.spec.ts).
    service = new ClientService(
      prisma,
      audit,
      email,
      onboarding,
      mockClientBilling(),
      mockDeep<EventEmitter2>(),
    );

    // findById (previo a la tx) — cliente sin userId ni subusuarios para simplificar.
    prisma.client.findFirst.mockResolvedValue({
      id: CLIENT,
      name: 'Cliente Demo',
      userId: null,
      status: 'ACTIVE',
    } as never);

    prisma.$transaction.mockImplementation(async (cb: unknown) => {
      const tx = mockDeep<Prisma.TransactionClient>();
      tx.user.findMany.mockResolvedValue([] as never);
      lastTx = tx;
      return (cb as (t: Prisma.TransactionClient) => Promise<unknown>)(tx);
    });
  });

  // ── R3: cierre honesto al deshabilitar ─────────────────────────────────────
  describe('DISABLED → cierre honesto (R3)', () => {
    beforeEach(() => {
      // el barrido incluye IN_REVIEW (tombstone) además de OPEN/IN_PROGRESS
      // (lo verificamos en el where). Devolvemos tickets de distintos estados.
    });

    function stubOpenTickets(tickets: Array<{ id: string; status: string }>) {
      // dentro de la tx: closeOpenTicketsForDisabledClient hace ticket.findMany
      prisma.$transaction.mockImplementation(async (cb: unknown) => {
        const tx = mockDeep<Prisma.TransactionClient>();
        tx.user.findMany.mockResolvedValue([] as never);
        tx.ticket.findMany.mockResolvedValue(tickets as never);
        lastTx = tx;
        return (cb as (t: Prisma.TransactionClient) => Promise<unknown>)(tx);
      });
    }

    it('barre OPEN/IN_PROGRESS/IN_REVIEW (incluye el tombstone)', async () => {
      stubOpenTickets([]);
      await service.changeStatus(ORG, CLIENT, 'DISABLED', ACTOR);

      const where = lastTx.ticket.findMany.mock.calls[0][0].where as Record<string, any>;
      expect(where.clientId).toBe(CLIENT);
      expect(where.status.in).toEqual(expect.arrayContaining(['OPEN', 'IN_PROGRESS', 'IN_REVIEW']));
    });

    it('cierra cada ticket con closeNote + closedBy SIN pisar adminNotes', async () => {
      stubOpenTickets([{ id: 't1', status: 'IN_PROGRESS' }]);
      await service.changeStatus(ORG, CLIENT, 'DISABLED', ACTOR);

      const data = lastTx.ticket.update.mock.calls[0][0].data as Record<string, unknown>;
      expect(data).toMatchObject({
        status: 'CLOSED',
        closeNote: 'Cliente deshabilitado',
        closedByUserId: ACTOR,
      });
      expect(data.closedAt).toBeInstanceOf(Date);
      // ⚠️ La clave de R3: adminNotes NO se toca (antes el updateMany lo destruía).
      expect(data).not.toHaveProperty('adminNotes');
    });

    it('escribe un TicketEvent con fromValue real + metadata CLIENT_DISABLED (fuente de R4)', async () => {
      stubOpenTickets([{ id: 't1', status: 'IN_REVIEW' }]);
      await service.changeStatus(ORG, CLIENT, 'DISABLED', ACTOR);

      const ev = lastTx.ticketEvent.create.mock.calls[0][0].data as Record<string, unknown>;
      expect(ev).toMatchObject({
        ticketId: 't1',
        type: 'STATUS_CHANGE',
        fromValue: 'IN_REVIEW',
        toValue: 'CLOSED',
        source: 'SYSTEM',
        metadata: { reason: 'CLIENT_DISABLED' },
      });
    });

    it('cierra por ticket (loop), no con un updateMany mudo', async () => {
      stubOpenTickets([
        { id: 't1', status: 'OPEN' },
        { id: 't2', status: 'IN_PROGRESS' },
      ]);
      await service.changeStatus(ORG, CLIENT, 'DISABLED', ACTOR);

      expect(lastTx.ticket.update).toHaveBeenCalledTimes(2);
      expect(lastTx.ticketEvent.create).toHaveBeenCalledTimes(2);
      expect(lastTx.ticket.updateMany).not.toHaveBeenCalled();
    });
  });

  // ── R4: restauración al reactivar ──────────────────────────────────────────
  describe('ACTIVE → restauración total (R4)', () => {
    // El discriminador es `closeReason: null` a nivel TICKET (el cierre por
    // deshabilitación es el único que NO setea motivo). El findMany del service
    // ya viene filtrado por eso; el mock devuelve lo que se le pasa, y aparte
    // asertamos el where para congelar la exclusión de cancelaciones manuales.
    function setup(
      autoClosedTickets: Array<{ id: string }>,
      fromValueByTicket: Record<string, string | null>,
    ) {
      prisma.$transaction.mockImplementation(async (cb: unknown) => {
        const tx = mockDeep<Prisma.TransactionClient>();
        tx.ticket.findMany.mockResolvedValue(autoClosedTickets as never);
        tx.ticketEvent.findFirst.mockImplementation((args: any) => {
          const id = args.where.ticketId as string;
          const fromValue = fromValueByTicket[id];
          return Promise.resolve(fromValue === undefined ? null : ({ fromValue } as never));
        });
        lastTx = tx;
        return (cb as (t: Prisma.TransactionClient) => Promise<unknown>)(tx);
      });
    }

    it('el discriminador es closeReason:null → las cancelaciones manuales quedan fuera por DB (R4.3 + fix ALTO)', async () => {
      setup([], {});
      await service.changeStatus(ORG, CLIENT, 'ACTIVE', ACTOR);

      // Regresión del bug ALTO: la restauración NO puede depender de la metadata
      // del evento (la cancelación manual escribe type:'CLOSED', que la query de
      // evento no vería, revivendo un ticket cancelado a mano). El where del
      // ticket excluye a nivel DB todo lo que tenga closeReason (manuales + históricos).
      const where = lastTx.ticket.findMany.mock.calls[0][0].where as Record<string, unknown>;
      expect(where).toMatchObject({ clientId: CLIENT, status: 'CLOSED', closeReason: null });
    });

    it('restaura al estado natural (fromValue del cierre) y limpia los campos + evento espejo', async () => {
      setup([{ id: 't1' }], { t1: 'IN_PROGRESS' });
      await service.changeStatus(ORG, CLIENT, 'ACTIVE', ACTOR);

      const data = lastTx.ticket.update.mock.calls[0][0].data as Record<string, unknown>;
      expect(data).toMatchObject({
        status: 'IN_PROGRESS',
        closedAt: null,
        closeReason: null,
        closeNote: null,
        closedByUserId: null,
      });
      const ev = lastTx.ticketEvent.create.mock.calls[0][0].data as Record<string, unknown>;
      expect(ev).toMatchObject({
        fromValue: 'CLOSED',
        toValue: 'IN_PROGRESS',
        source: 'SYSTEM',
        metadata: { reason: 'CLIENT_REACTIVATED' },
      });
    });

    it('restaura un IN_REVIEW histórico a su estado natural (no lo normaliza)', async () => {
      setup([{ id: 't1' }], { t1: 'IN_REVIEW' });
      await service.changeStatus(ORG, CLIENT, 'ACTIVE', ACTOR);

      const data = lastTx.ticket.update.mock.calls[0][0].data as Record<string, unknown>;
      expect(data.status).toBe('IN_REVIEW');
    });

    it('defensivo: un auto-cerrado sin evento de cierre cae a OPEN (fallback)', async () => {
      setup([{ id: 't1' }], { t1: undefined as never });
      await service.changeStatus(ORG, CLIENT, 'ACTIVE', ACTOR);

      const data = lastTx.ticket.update.mock.calls[0][0].data as Record<string, unknown>;
      expect(data.status).toBe('OPEN');
    });

    it('R4.5: reactivar sin tickets auto-cerrados es no-op (idempotente)', async () => {
      setup([], {});
      await service.changeStatus(ORG, CLIENT, 'ACTIVE', ACTOR);

      expect(lastTx.ticket.update).not.toHaveBeenCalled();
      expect(lastTx.ticketEvent.create).not.toHaveBeenCalled();
    });
  });
});

/**
 * esperando-cliente (T7): disabling and enabling a client with tickets waiting on it.
 *
 * - Disabling also closes WAITING_CLIENT tickets (assumption, the owner can veto it): a
 *   disabled client gets no reminders. The ticket leaves the wait through leaveWaiting.
 * - Enabling restores the tickets that disabling closed (closeReason null), a waiting one back
 *   to WAITING_CLIENT with a fresh wait, and keeps the ones closed for inactivity in CLOSED
 *   (TKWAIT-R16).
 *
 * Dates are June 2026 in Asunción (UTC-3), default calendar.
 */
describe('ClientService.changeStatus — tickets waiting on the client (TKWAIT)', () => {
  let service: ClientService;
  let prisma: DeepMockProxy<PrismaService>;
  let txs: Array<DeepMockProxy<Prisma.TransactionClient>>;
  let ticketRows: Array<Record<string, unknown>>;
  let fromValueByTicket: Record<string, string>;
  let outbox: DeepMockProxy<OutboxService>;
  /** What happened, in order: each commit and each Onnix notify. */
  let order: string[];

  const ORG = 'org-1';
  const CLIENT = 'client-1';
  const ACTOR = 'user-admin-1';
  const NOW = new Date('2026-06-17T13:00:00Z'); // Wednesday 10:00
  const WAIT_START = new Date('2026-06-15T13:00:00Z'); // Monday 10:00

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW);
    prisma = mockDeep<PrismaService>();
    outbox = mockDeep<OutboxService>();
    order = [];
    outbox.enqueueTx.mockResolvedValue(true);
    outbox.notifyEnqueued.mockImplementation(() => {
      order.push('notify');
    });
    service = new ClientService(
      prisma,
      mockDeep<AuditService>(),
      mockDeep<EmailInvitationService>(),
      mockDeep<OnboardingService>(),
      mockClientBilling(),
      mockDeep<EventEmitter2>(),
      outbox,
    );
    prisma.client.findFirst.mockResolvedValue({
      id: CLIENT,
      name: 'Cliente Demo',
      userId: null,
      status: 'ACTIVE',
    } as never);
    txs = [];
    ticketRows = [];
    fromValueByTicket = {};

    // The tx behaves like the database: findMany filters `ticketRows` by clientId, status and
    // closeReason, as the real `where` would.
    prisma.$transaction.mockImplementation(async (cb: unknown) => {
      const tx = mockDeep<Prisma.TransactionClient>();
      tx.user.findMany.mockResolvedValue([] as never);
      tx.businessHoursConfig.findUnique.mockResolvedValue(null as never);
      tx.holiday.findMany.mockResolvedValue([] as never);
      tx.ticket.findMany.mockImplementation(((args: { where: Record<string, any> }) => {
        const { clientId, status, closeReason } = args.where;
        return Promise.resolve(
          ticketRows.filter(
            (r) =>
              r.clientId === clientId &&
              (typeof status === 'string' ? r.status === status : status.in.includes(r.status)) &&
              (!('closeReason' in args.where) || r.closeReason === closeReason),
          ),
        );
      }) as never);
      tx.ticketEvent.findFirst.mockImplementation(((args: { where: { ticketId: string } }) =>
        Promise.resolve(
          fromValueByTicket[args.where.ticketId] ? { fromValue: fromValueByTicket[args.where.ticketId] } : null,
        )) as never);
      txs.push(tx);
      const out = await (cb as (t: Prisma.TransactionClient) => Promise<unknown>)(tx);
      order.push('commit');
      return out;
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  /** The `ticket.findMany` select of the first transaction. */
  function ticketSelect() {
    return (txs[0].ticket.findMany.mock.calls[0][0] as { select: Record<string, unknown> }).select;
  }

  /** Every ticket write of the call, as `{ where, data }`. */
  function ticketWrites() {
    return txs.flatMap((tx) => tx.ticket.update.mock.calls.map((c) => c[0]));
  }

  it('[TKWAIT-R16] re-enabling a client keeps its tickets closed for client inactivity in CLOSED', async () => {
    ticketRows = [
      { id: 't-inactive', clientId: CLIENT, status: 'CLOSED', closeReason: 'CLIENT_INACTIVITY', firstResponseAt: null },
      { id: 't-disabled', clientId: CLIENT, status: 'CLOSED', closeReason: null, firstResponseAt: null },
    ];
    fromValueByTicket = { 't-disabled': 'IN_PROGRESS', 't-inactive': 'WAITING_CLIENT' };

    await service.changeStatus(ORG, CLIENT, 'ACTIVE', ACTOR);

    expect(ticketWrites().map((w) => w.where)).toEqual([{ id: 't-disabled' }]);
    const restoredEvents = txs.flatMap((tx) => tx.ticketEvent.create.mock.calls.map((c) => c[0].data.ticketId));
    expect(restoredEvents).toEqual(['t-disabled']);
  });

  it('[TKWAIT-R16] disabling a client also closes its waiting tickets and ends the wait (assumption: no reminders to a disabled client)', async () => {
    ticketRows = [
      {
        id: 't-waiting',
        clientId: CLIENT,
        organizationId: ORG,
        status: 'WAITING_CLIENT',
        waitingSince: WAIT_START,
        resolutionDeadline: new Date('2026-06-18T20:00:00Z'), // Thursday 17:00
      },
    ];

    await service.changeStatus(ORG, CLIENT, 'DISABLED', ACTOR);

    // 1080 business minutes waited (Mon 10:00 → Wed 10:00): the deadline moves to Monday 22 17:00.
    expect(ticketWrites()).toEqual([
      {
        where: { id: 't-waiting' },
        data: {
          status: 'CLOSED',
          closedAt: NOW,
          closeNote: 'Cliente deshabilitado',
          closedByUserId: ACTOR,
          waitingSince: null,
          resolutionDeadline: new Date('2026-06-22T20:00:00Z'),
        },
      },
    ]);
    expect(txs[0].ticketEvent.create.mock.calls[0][0].data).toMatchObject({
      ticketId: 't-waiting',
      type: 'STATUS_CHANGE',
      fromValue: 'WAITING_CLIENT',
      toValue: 'CLOSED',
      metadata: { reason: 'CLIENT_DISABLED' },
    });
  });

  it('[TKWAIT-R16] re-enabling restores a ticket closed while waiting to WAITING_CLIENT with a fresh wait', async () => {
    ticketRows = [{ id: 't1', clientId: CLIENT, status: 'CLOSED', closeReason: null, firstResponseAt: WAIT_START }];
    fromValueByTicket = { t1: 'WAITING_CLIENT' };

    await service.changeStatus(ORG, CLIENT, 'ACTIVE', ACTOR);

    expect(ticketWrites()).toEqual([
      {
        where: { id: 't1' },
        data: {
          status: 'WAITING_CLIENT',
          closedAt: null,
          closeReason: null,
          closeNote: null,
          closedByUserId: null,
          waitingSince: NOW,
          waitingRemindersSent: 0,
        },
      },
    ]);
  });

  it('[TKWAIT-R17] disabling a client queues STATUS_CHANGED for Onnix for each support ticket that leaves WAITING_CLIENT', async () => {
    const waiting = { clientId: CLIENT, organizationId: ORG, status: 'WAITING_CLIENT', waitingSince: WAIT_START, resolutionDeadline: null };
    ticketRows = [
      { id: 't-support', category: 'SUPPORT_REQUEST', ...waiting },
      { id: 't-dev', category: 'NEW_DEVELOPMENT', ...waiting },
      { id: 't-open', category: 'SUPPORT_REQUEST', clientId: CLIENT, organizationId: ORG, status: 'OPEN', waitingSince: null, resolutionDeadline: null },
    ];

    await service.changeStatus(ORG, CLIENT, 'DISABLED', ACTOR);

    expect(ticketSelect()).toMatchObject({ category: true, organizationId: true });
    expect(outbox.enqueueTx.mock.calls).toEqual([
      [txs[0], { eventType: 'STATUS_CHANGED', aggregateId: 't-support', organizationId: ORG, payload: { ticketId: 't-support' } }],
    ]);
    expect(order).toEqual(['commit', 'notify']);
  });

  it('[TKWAIT-R17] re-enabling a client queues STATUS_CHANGED for Onnix for each support ticket restored to WAITING_CLIENT', async () => {
    const closed = { clientId: CLIENT, organizationId: ORG, status: 'CLOSED', closeReason: null, firstResponseAt: WAIT_START };
    ticketRows = [
      { id: 't-support', category: 'SUPPORT_REQUEST', ...closed },
      { id: 't-dev', category: 'NEW_DEVELOPMENT', ...closed },
      { id: 't-progress', category: 'SUPPORT_REQUEST', ...closed },
    ];
    fromValueByTicket = { 't-support': 'WAITING_CLIENT', 't-dev': 'WAITING_CLIENT', 't-progress': 'IN_PROGRESS' };

    await service.changeStatus(ORG, CLIENT, 'ACTIVE', ACTOR);

    expect(ticketSelect()).toMatchObject({ category: true, organizationId: true });
    expect(outbox.enqueueTx.mock.calls).toEqual([
      [txs[0], { eventType: 'STATUS_CHANGED', aggregateId: 't-support', organizationId: ORG, payload: { ticketId: 't-support' } }],
    ]);
    expect(order).toEqual(['commit', 'notify']);
  });

  it('[TKWAIT-R16] preserve: disabling and re-enabling a client handles an OPEN ticket exactly as before', async () => {
    ticketRows = [{ id: 't-open', clientId: CLIENT, organizationId: ORG, status: 'OPEN', waitingSince: null, resolutionDeadline: null }];
    await service.changeStatus(ORG, CLIENT, 'DISABLED', ACTOR);

    expect(ticketWrites()).toEqual([
      {
        where: { id: 't-open' },
        data: { status: 'CLOSED', closedAt: NOW, closeNote: 'Cliente deshabilitado', closedByUserId: ACTOR },
      },
    ]);

    txs = [];
    ticketRows = [{ id: 't-open', clientId: CLIENT, status: 'CLOSED', closeReason: null, firstResponseAt: null }];
    fromValueByTicket = { 't-open': 'OPEN' };
    await service.changeStatus(ORG, CLIENT, 'ACTIVE', ACTOR);

    expect(ticketWrites()).toEqual([
      {
        where: { id: 't-open' },
        data: { status: 'OPEN', closedAt: null, closeReason: null, closeNote: null, closedByUserId: null },
      },
    ]);
    expect(outbox.enqueueTx).not.toHaveBeenCalled();
    expect(outbox.notifyEnqueued).not.toHaveBeenCalled();
  });
});
