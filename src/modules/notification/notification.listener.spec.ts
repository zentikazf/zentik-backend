import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { NotificationListener } from './notification.listener';
import { NotificationService } from './notification.service';
import { PrismaService } from '../../database/prisma.service';

describe('NotificationListener — ticket.updated status label', () => {
  let listener: NotificationListener;
  let notifications: DeepMockProxy<NotificationService>;
  let prisma: DeepMockProxy<PrismaService>;

  beforeEach(() => {
    notifications = mockDeep<NotificationService>();
    prisma = mockDeep<PrismaService>();
    listener = new NotificationListener(notifications, prisma);
    prisma.ticket.findUnique.mockResolvedValue({
      title: 'No puedo entrar',
      createdByUserId: null,
      client: { userId: 'client-user-1' },
      task: { assignments: [] },
    } as never);
  });

  it('[TKWAIT-R1] a ticket moved to WAITING_CLIENT notifies "Esperando al cliente"', async () => {
    await listener.handleTicketUpdated({
      ticketId: 'ticket-1',
      previousStatus: 'IN_PROGRESS',
      status: 'WAITING_CLIENT',
      userId: 'staff-1',
    });

    expect(notifications.create).toHaveBeenCalledWith({
      userId: 'client-user-1',
      type: 'TICKET_UPDATED',
      title: 'Ticket actualizado',
      body: '"No puedo entrar" cambio a estado: Esperando al cliente',
      metadata: { ticketId: 'ticket-1', status: 'WAITING_CLIENT', previousStatus: 'IN_PROGRESS' },
    });
  });
});

/**
 * esperando-cliente (T7): the close for inactivity sends its own notice (TKWAIT-R9) and emits
 * `ticket.updated` with no actor. The users that already got that notice travel in
 * `metadata.notifiedUserIds`, so the generic "Ticket actualizado" notice skips them.
 */
describe('NotificationListener — ticket.updated after a close for inactivity', () => {
  let listener: NotificationListener;
  let notifications: DeepMockProxy<NotificationService>;
  let prisma: DeepMockProxy<PrismaService>;

  beforeEach(() => {
    notifications = mockDeep<NotificationService>();
    prisma = mockDeep<PrismaService>();
    listener = new NotificationListener(notifications, prisma);
    prisma.ticket.findUnique.mockResolvedValue({
      title: 'No puedo entrar',
      createdByUserId: 'client-user-1',
      client: { userId: 'client-user-1' },
      task: { assignments: [{ userId: 'staff-2' }] },
    } as never);
  });

  it('[TKWAIT-R9] the generic status notice skips the users that already got the close notice', async () => {
    await listener.handleTicketUpdated({
      ticketId: 'ticket-1',
      previousStatus: 'WAITING_CLIENT',
      status: 'CLOSED',
      metadata: { fromTicketUpdate: true, closed: true, notifiedUserIds: ['client-user-1'] },
    });

    expect(notifications.create).toHaveBeenCalledTimes(1);
    expect(notifications.create).toHaveBeenCalledWith({
      userId: 'staff-2',
      type: 'TICKET_UPDATED',
      title: 'Ticket actualizado',
      body: '"No puedo entrar" cambio a estado: Cerrado',
      metadata: { ticketId: 'ticket-1', status: 'CLOSED', previousStatus: 'WAITING_CLIENT' },
    });
  });

  it('[TKWAIT-R9] preserve: a staff cancel still notifies the client owner and the assignee', async () => {
    await listener.handleTicketUpdated({
      ticketId: 'ticket-1',
      previousStatus: 'IN_PROGRESS',
      status: 'CLOSED',
      userId: 'staff-1',
      metadata: { fromTicketUpdate: true, closed: true },
    });

    expect(notifications.create.mock.calls.map((c) => c[0].userId).sort()).toEqual(['client-user-1', 'staff-2']);
  });
});
