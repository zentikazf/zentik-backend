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

/**
 * esperando-cliente (T7): the reminder and the close notice of a wait. They go to client
 * recipients only and ignore notification preferences: a client who turned off status emails
 * would otherwise see the ticket close without notice.
 */
describe('NotificationEmailService — waiting-on-the-client notices (TKWAIT)', () => {
  let service: NotificationEmailService;
  let prisma: DeepMockProxy<PrismaService>;
  let dispatcher: DeepMockProxy<AsyncEmailDispatcher>;

  const CLIENT = {
    id: 'client-user-1',
    name: 'Ana',
    email: 'ana@client.test',
    notificationEmail: null,
    clientProfile: { organization: { name: 'Org', logo: null } },
    clientGroup: null,
  };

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
    // The client turned every email off: the waiting notices still go out.
    prisma.userNotificationPreference.findUnique.mockResolvedValue({ enabled: false } as never);
    prisma.user.findUnique.mockResolvedValue(CLIENT as never);
  });

  const base = {
    recipientUserId: 'client-user-1',
    ticketNumber: '20260615-001',
    ticketTitle: 'No puedo entrar',
    ticketId: 'ticket-1',
  };

  it('[TKWAIT-R7] the reminder email reaches a client recipient with its title and the closing date, ignoring preferences', async () => {
    const sent = await service.sendTicketWaitingToClient({
      ...base,
      kind: 'reminder',
      closesOn: new Date('2026-06-22T11:30:00Z'),
    });

    expect(sent).toBe(true);
    expect(prisma.userNotificationPreference.findUnique).not.toHaveBeenCalled();
    expect(dispatcher.dispatch).toHaveBeenCalledTimes(1);
    const mail = dispatcher.dispatch.mock.calls[0][0];
    expect(mail).toMatchObject({
      to: 'ana@client.test',
      subject: '[Org] Tu ticket #20260615-001 espera tu respuesta',
      fromName: 'Org',
    });
    expect(mail.html).toContain(
      'Necesitamos tu respuesta para seguir con &quot;No puedo entrar&quot;. Si no respondés, lo cerramos el 22/06/2026 a las 08:30.',
    );
    expect(mail.html).toContain('https://app.test/portal/tickets/ticket-1');
  });

  it('[TKWAIT-R9] the close email reads "Si todavía necesitás ayuda, abrí un nuevo ticket desde el portal."', async () => {
    const sent = await service.sendTicketWaitingToClient({ ...base, kind: 'closed' });

    expect(sent).toBe(true);
    expect(dispatcher.dispatch).toHaveBeenCalledTimes(1);
    const mail = dispatcher.dispatch.mock.calls[0][0];
    expect(mail).toMatchObject({
      to: 'ana@client.test',
      subject: '[Org] Cerramos tu ticket #20260615-001 por falta de respuesta',
      fromName: 'Org',
    });
    expect(mail.html).toContain('Si todavía necesitás ayuda, abrí un nuevo ticket desde el portal.');
    expect(mail.html).toContain('https://app.test/portal/tickets');
  });

  it('[TKWAIT-R7] a staff member of the chat is not a client recipient: no email', async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...CLIENT,
      id: 'staff-1',
      email: 'staff@team.test',
      clientProfile: null,
      clientGroup: null,
    } as never);

    const sent = await service.sendTicketWaitingToClient({ ...base, recipientUserId: 'staff-1', kind: 'reminder' });

    expect(sent).toBe(false);
    expect(dispatcher.dispatch).not.toHaveBeenCalled();
  });

  it('[TKWAIT-R7] the in-app copy of a waiting notice sends no second email', async () => {
    prisma.userNotificationPreference.findUnique.mockResolvedValue({ enabled: true } as never);

    await service.sendFromNotification({
      userId: 'client-user-1',
      type: 'TICKET_UPDATED',
      title: 'Tu ticket #20260615-001 espera tu respuesta',
      message: 'x',
      data: { ticketId: 'ticket-1', status: 'WAITING_CLIENT', waitingNotice: 'reminder' },
    });

    expect(dispatcher.dispatch).not.toHaveBeenCalled();
  });

  it('[TKWAIT-R7] preserve: any other status notice still emails a client who opted in', async () => {
    prisma.userNotificationPreference.findUnique.mockResolvedValue({ enabled: true } as never);

    await service.sendFromNotification({
      userId: 'client-user-1',
      type: 'TICKET_UPDATED',
      title: 'Ticket actualizado',
      message: '"No puedo entrar" cambio a estado: Cerrado',
      data: { ticketId: 'ticket-1', status: 'CLOSED', previousStatus: 'IN_PROGRESS' },
    });

    expect(dispatcher.dispatch).toHaveBeenCalledTimes(1);
    expect(dispatcher.dispatch.mock.calls[0][0].subject).toBe('[Org] Ticket actualizado');
  });
});
