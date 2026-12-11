import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { NotificationEmailService } from './notification-email.service';
import { PrismaService } from '../../database/prisma.service';
import { AppConfigService } from '../../config/app.config';
import { EmailService } from '../../infrastructure/email/email.service';
import { AsyncEmailDispatcher } from '../../infrastructure/email/async-email-dispatcher.service';

describe('NotificationEmailService — ticket status badge', () => {
  let service: NotificationEmailService;
  let prisma: DeepMockProxy<PrismaService>;
  let dispatcher: DeepMockProxy<AsyncEmailDispatcher>;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    dispatcher = mockDeep<AsyncEmailDispatcher>();
    const emailService = mockDeep<EmailService>();
    (emailService as unknown as { isEnabled: boolean }).isEnabled = true;
    service = new NotificationEmailService(
      prisma,
      { webUrl: 'https://app.test' } as AppConfigService,
      emailService,
      dispatcher,
    );
    prisma.userNotificationPreference.findUnique.mockResolvedValue({ enabled: true } as never);
    prisma.user.findUnique.mockResolvedValue({
      id: 'client-user-1',
      name: 'Ana',
      email: 'ana@client.test',
      notificationEmail: null,
      clientProfile: { organization: { name: 'Org', logo: null } },
      clientGroup: null,
    } as never);
  });

  it('[TKWAIT-R1] a chat reply on a waiting ticket shows the status "Esperando al cliente"', async () => {
    await service.sendChatTicketReplyToClient({
      recipientUserId: 'client-user-1',
      senderName: 'Soporte',
      ticketNumber: '20260615-001',
      ticketTitle: 'No puedo entrar',
      ticketStatus: 'WAITING_CLIENT',
      ticketId: 'ticket-1',
      messageContent: 'Nos pasás una captura?',
    });

    expect(dispatcher.dispatch).toHaveBeenCalledTimes(1);
    const html = dispatcher.dispatch.mock.calls[0][0].html;
    expect(html).toContain('Esperando al cliente');
    expect(html).not.toContain('WAITING_CLIENT');
  });
});
