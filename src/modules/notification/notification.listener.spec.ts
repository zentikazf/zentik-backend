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
