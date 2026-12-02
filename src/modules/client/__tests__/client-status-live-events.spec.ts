import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { ClientService } from '../client.service';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { EmailInvitationService } from '../../../infrastructure/email/email-invitation.service';
import { OnboardingService } from '../../auth/onboarding/onboarding.service';
import { mockClientBilling } from './client-billing-rollup.mock';

/**
 * #80 R5.9 (P5 → 5A) — deshabilitar, archivar o reactivar un cliente avisa en vivo a la bandeja.
 *
 * - Al cerrar sus tickets abiertos: un `ticket.closed` por ticket.
 * - Al restaurarlos: un `ticket.updated` por ticket, SIN `status`. El listener de notificaciones avisa los
 *   cambios de estado al cliente, al creador y a los asignados (push y email); la reactivación nunca
 *   notificó y no tiene que empezar a hacerlo.
 *
 * El gateway reenvía a la sala `org:{orgId}` solo los eventos con `organizationId`. Salen después del
 * commit: si la transacción vuelve atrás, no sale ninguno.
 * Prisma MOCKEADO — no toca DB.
 */
describe('ClientService.changeStatus — avisos en vivo de los tickets (#80 R5.9)', () => {
  const ORG = 'org-1';
  const CLIENT = 'client-1';
  const ACTOR = 'user-admin-1';

  let prisma: DeepMockProxy<PrismaService>;
  let eventEmitter: DeepMockProxy<EventEmitter2>;
  let service: ClientService;
  /** Eventos `ticket.*` emitidos mientras corría la transacción (tiene que ser 0). */
  let emittedInsideTx: number;

  function ticketEvents() {
    return eventEmitter.emit.mock.calls.filter(([name]) => String(name).startsWith('ticket.'));
  }

  /** Lo que ve la transacción: los tickets abiertos (al deshabilitar) o los auto-cerrados (al reactivar). */
  function givenTx(opts: {
    open?: Array<{ id: string; status: string }>;
    autoClosed?: Array<{ id: string }>;
    rollback?: boolean;
  }) {
    prisma.$transaction.mockImplementation(async (cb: unknown) => {
      const tx = mockDeep<Prisma.TransactionClient>();
      tx.user.findMany.mockResolvedValue([] as never);
      tx.ticket.findMany.mockImplementation(((args: { where: { status: unknown } }) =>
        Promise.resolve(args.where.status === 'CLOSED' ? (opts.autoClosed ?? []) : (opts.open ?? []))) as never);
      tx.ticketEvent.findFirst.mockResolvedValue({ fromValue: 'IN_PROGRESS' } as never);
      if (opts.rollback) {
        tx.ticketEvent.create.mockRejectedValue(new Error('rollback'));
      }
      const result = await (cb as (t: Prisma.TransactionClient) => Promise<unknown>)(tx);
      emittedInsideTx = ticketEvents().length;
      return result;
    });
  }

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    eventEmitter = mockDeep<EventEmitter2>();
    service = new ClientService(
      prisma,
      mockDeep<AuditService>(),
      mockDeep<EmailInvitationService>(),
      mockDeep<OnboardingService>(),
      mockClientBilling(),
      eventEmitter,
    );
    prisma.client.findFirst.mockResolvedValue({
      id: CLIENT,
      name: 'Cliente Demo',
      userId: null,
      status: 'ACTIVE',
    } as never);
    emittedInsideTx = -1;
  });

  it.each(['DISABLED', 'ARCHIVED'] as const)(
    '%s: un ticket.closed por cada ticket cerrado, con organizationId, después del commit',
    async (status) => {
      givenTx({
        open: [
          { id: 't1', status: 'OPEN' },
          { id: 't2', status: 'IN_PROGRESS' },
        ],
      });

      await service.changeStatus(ORG, CLIENT, status, ACTOR);

      expect(emittedInsideTx).toBe(0);
      expect(ticketEvents()).toEqual([
        [
          'ticket.closed',
          expect.objectContaining({
            ticketId: 't1',
            organizationId: ORG,
            previousStatus: 'OPEN',
            reason: 'CLIENT_DISABLED',
            userId: ACTOR,
          }),
        ],
        [
          'ticket.closed',
          expect.objectContaining({
            ticketId: 't2',
            organizationId: ORG,
            previousStatus: 'IN_PROGRESS',
            reason: 'CLIENT_DISABLED',
            userId: ACTOR,
          }),
        ],
      ]);
    },
  );

  it('ACTIVE: un ticket.updated por cada ticket restaurado, con organizationId y sin status, después del commit', async () => {
    givenTx({ autoClosed: [{ id: 't1' }, { id: 't2' }] });

    await service.changeStatus(ORG, CLIENT, 'ACTIVE', ACTOR);

    expect(emittedInsideTx).toBe(0);
    expect(ticketEvents()).toEqual([
      ['ticket.updated', expect.objectContaining({ ticketId: 't1', organizationId: ORG })],
      ['ticket.updated', expect.objectContaining({ ticketId: 't2', organizationId: ORG })],
    ]);
    for (const [, payload] of ticketEvents()) {
      expect(payload).not.toHaveProperty('status');
    }
  });

  it('sin tickets afectados no emite nada', async () => {
    givenTx({});

    await service.changeStatus(ORG, CLIENT, 'DISABLED', ACTOR);
    await service.changeStatus(ORG, CLIENT, 'ACTIVE', ACTOR);

    expect(ticketEvents()).toEqual([]);
  });

  it('si la transacción vuelve atrás, no sale ningún evento de ticket', async () => {
    givenTx({ open: [{ id: 't1', status: 'OPEN' }], rollback: true });

    await expect(service.changeStatus(ORG, CLIENT, 'DISABLED', ACTOR)).rejects.toThrow('rollback');

    expect(ticketEvents()).toEqual([]);
  });
});
