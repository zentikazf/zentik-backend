import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { MessageService } from './chat.service';
import { PrismaService } from '../../database/prisma.service';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { OutboxService } from '../sync/outbox.service';
import { TicketEventsService } from '../ticket/ticket-events.service';
import { calculateBusinessDeadline } from '../sla/sla.util';
import { SendMessageDto } from './dto/send-message.dto';

/**
 * esperando-cliente (T6): a client reply in the chat of a waiting ticket brings it back
 * to the team.
 *
 * `MessageService.create` claims WAITING_CLIENT -> IN_PROGRESS inside the transaction that
 * saves the message, before saving it. Only the winner of the claim writes the status change.
 * Prisma is mocked: no test touches a database.
 *
 * Dates are June 2026 in Asunción (UTC-3): Monday the 15th at 10:00 is 2026-06-15T13:00Z.
 */
describe('MessageService.create — client reply on a waiting ticket (TKWAIT)', () => {
  let service: MessageService;
  let prisma: DeepMockProxy<PrismaService>;
  let eventEmitter: DeepMockProxy<EventEmitter2>;
  let storage: DeepMockProxy<StorageService>;
  let outbox: DeepMockProxy<OutboxService>;
  let events: DeepMockProxy<TicketEventsService>;
  let tx: DeepMockProxy<Prisma.TransactionClient>;
  /** What happened, in order, across the transaction and the post-commit steps. */
  let order: string[];

  const CHANNEL = 'channel-1';
  const TICKET = 'ticket-1';
  const ORG = 'org-1';
  const PROJECT = 'project-1';
  const CLIENT = 'client-1';
  const CLIENT_USER = 'user-client-1';
  const STAFF_USER = 'user-staff-1';
  const MESSAGE = 'message-1';

  const WAIT_START = new Date('2026-06-15T13:00:00Z'); // Monday 10:00
  const WAIT_END = new Date('2026-06-17T13:00:00Z'); // Wednesday 10:00
  const DEADLINE = new Date('2026-06-18T20:00:00Z'); // Thursday 17:00

  const dto: SendMessageDto = { content: 'Acá van los datos que pidieron' };

  /** The ticket as the channel read returns it. */
  function waitingTicket(extra: Record<string, unknown> = {}) {
    return {
      id: TICKET,
      status: 'WAITING_CLIENT',
      category: 'SUPPORT_REQUEST',
      organizationId: ORG,
      title: 'No puedo facturar',
      projectId: PROJECT,
      clientId: CLIENT,
      waitingSince: WAIT_START,
      resolutionDeadline: DEADLINE,
      closeReason: null,
      ...extra,
    };
  }

  /**
   * Sender and the ticket behind the channel. A client sub-user carries `clientId`; the
   * client's account owner has `clientId: null` and is linked through `Client.userId`
   * (`clientProfile`); staff has neither.
   */
  function arrange(sender: 'client' | 'owner' | 'staff', ticket: Record<string, unknown>) {
    prisma.user.findUnique.mockResolvedValue({
      clientId: sender === 'client' ? CLIENT : null,
      clientProfile: sender === 'owner' ? { id: CLIENT } : null,
    } as never);
    prisma.channel.findUnique.mockResolvedValue({ ticket } as never);
  }

  /** The `ticket.updated` emits. */
  function ticketUpdatedEmits() {
    return eventEmitter.emit.mock.calls.filter(([name]) => name === 'ticket.updated');
  }

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(WAIT_END);
    prisma = mockDeep<PrismaService>();
    eventEmitter = mockDeep<EventEmitter2>();
    storage = mockDeep<StorageService>();
    outbox = mockDeep<OutboxService>();
    events = mockDeep<TicketEventsService>();
    order = [];

    service = new MessageService(prisma, eventEmitter, storage, outbox, events);

    prisma.channelMember.findFirst.mockResolvedValue({ id: 'member-1' } as never);

    tx = mockDeep<Prisma.TransactionClient>();
    tx.ticket.updateMany.mockImplementation((() => {
      order.push('claim');
      return Promise.resolve({ count: 1 });
    }) as never);
    tx.message.create.mockImplementation((() => {
      order.push('message');
      return Promise.resolve({
        id: MESSAGE,
        content: dto.content,
        channelId: CHANNEL,
        user: { id: CLIENT_USER, name: 'Cliente', email: 'c@x.com', image: null, clientId: CLIENT },
        files: [],
      });
    }) as never);
    tx.channel.update.mockResolvedValue({ id: CHANNEL } as never);
    // The organization keeps the default calendar (08:30-17:30, Monday to Friday, Asunción).
    tx.businessHoursConfig.findUnique.mockResolvedValue(null as never);
    tx.holiday.findMany.mockResolvedValue([] as never);
    (prisma.$transaction as unknown as jest.Mock).mockImplementation(async (cb: unknown) => {
      const out = await (cb as (t: Prisma.TransactionClient) => Promise<unknown>)(tx);
      order.push('commit');
      return out;
    });

    outbox.enqueueTx.mockResolvedValue(true);
    outbox.notifyEnqueued.mockImplementation(() => {
      order.push('notify');
    });
    eventEmitter.emit.mockImplementation(((name: string) => {
      order.push(name);
      return true;
    }) as never);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('[TKWAIT-R6] a client message on a WAITING_CLIENT ticket claims it back to IN_PROGRESS before the message is saved', async () => {
    arrange('client', waitingTicket());

    const result = await service.create(CHANNEL, CLIENT_USER, dto);

    // Monday 10:00 -> Wednesday 10:00 is 2 business days of 9 hours: 1080 minutes.
    const moved = calculateBusinessDeadline(DEADLINE, 1080);
    expect(moved).toEqual(new Date('2026-06-22T20:00:00Z')); // next Monday 17:00
    expect(tx.ticket.updateMany).toHaveBeenCalledTimes(1);
    expect(tx.ticket.updateMany).toHaveBeenCalledWith({
      where: { id: TICKET, status: 'WAITING_CLIENT', waitingSince: WAIT_START },
      data: { status: 'IN_PROGRESS', waitingSince: null, resolutionDeadline: moved },
    });
    // The calendar is the ticket organization's, read in the same transaction.
    expect(tx.businessHoursConfig.findUnique).toHaveBeenCalledWith({ where: { organizationId: ORG } });
    expect(tx.holiday.findMany).toHaveBeenCalledWith({ where: { organizationId: ORG }, select: { date: true } });
    // The message is saved in the same transaction, after the claim.
    expect(tx.message.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { content: dto.content, channelId: CHANNEL, userId: CLIENT_USER } }),
    );
    expect(prisma.message.create).not.toHaveBeenCalled();
    expect(order.indexOf('claim')).toBeLessThan(order.indexOf('message'));
    expect(result).toMatchObject({ id: MESSAGE, senderType: 'client' });
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'message.sent',
      expect.objectContaining({ messageId: MESSAGE, channelId: CHANNEL, userId: CLIENT_USER }),
    );
  });

  it('[TKWAIT-R6] a message from the client account owner on a WAITING_CLIENT ticket also claims it back to IN_PROGRESS', async () => {
    arrange('owner', waitingTicket());

    await service.create(CHANNEL, CLIENT_USER, dto);

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: CLIENT_USER },
      select: { clientId: true, clientProfile: { select: { id: true } } },
    });
    expect(tx.ticket.updateMany).toHaveBeenCalledTimes(1);
    expect(tx.ticket.updateMany).toHaveBeenCalledWith({
      where: { id: TICKET, status: 'WAITING_CLIENT', waitingSince: WAIT_START },
      data: { status: 'IN_PROGRESS', waitingSince: null, resolutionDeadline: new Date('2026-06-22T20:00:00Z') },
    });
    expect(events.writeEventTx).toHaveBeenCalledTimes(1);
    expect(ticketUpdatedEmits()).toHaveLength(1);
  });

  it('[TKWAIT-R18] the status change of a client reply writes a SYSTEM STATUS_CHANGE event and emits ticket.updated after commit', async () => {
    arrange('client', waitingTicket());

    await service.create(CHANNEL, CLIENT_USER, dto);

    expect(events.writeEventTx).toHaveBeenCalledTimes(1);
    expect(events.writeEventTx).toHaveBeenCalledWith(tx, {
      ticketId: TICKET,
      type: 'STATUS_CHANGE',
      fromValue: 'WAITING_CLIENT',
      toValue: 'IN_PROGRESS',
      source: 'SYSTEM',
      userId: CLIENT_USER,
    });
    const emits = ticketUpdatedEmits();
    expect(emits).toHaveLength(1);
    expect(emits[0][1]).toEqual({
      type: 'ticket.updated',
      entity: 'ticket',
      entityId: TICKET,
      organizationId: ORG,
      // The client is the actor: the notification listener does not notify them of their own reply.
      userId: CLIENT_USER,
      data: undefined,
      oldData: undefined,
      ticketId: TICKET,
      title: 'No puedo facturar',
      previousStatus: 'WAITING_CLIENT',
      status: 'IN_PROGRESS',
      projectId: PROJECT,
      clientId: CLIENT,
      metadata: { fromTicketUpdate: true },
    });
    expect(order.indexOf('commit')).toBeLessThan(order.indexOf('ticket.updated'));
  });

  it('[TKWAIT-R17] the client reply queues STATUS_CHANGED for Onnix in the same transaction, then the comment', async () => {
    arrange('client', waitingTicket());

    await service.create(CHANNEL, CLIENT_USER, dto);

    expect(outbox.enqueueTx.mock.calls).toEqual([
      [tx, { eventType: 'STATUS_CHANGED', aggregateId: TICKET, organizationId: ORG, payload: { ticketId: TICKET } }],
      [tx, { eventType: 'COMMENT_ADDED', aggregateId: TICKET, organizationId: ORG, payload: { ticketId: TICKET, messageId: MESSAGE } }],
    ]);
    expect(outbox.notifyEnqueued).toHaveBeenCalledTimes(1);
    expect(order.indexOf('commit')).toBeLessThan(order.indexOf('notify'));
  });

  it('[TKWAIT-R6] a waiting ticket outside the Onnix scope also leaves the wait, with no outbox row', async () => {
    arrange('client', waitingTicket({ category: 'NEW_DEVELOPMENT' }));

    await service.create(CHANNEL, CLIENT_USER, dto);

    // The claim needs the transaction even when there is nothing to queue.
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.ticket.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'IN_PROGRESS' }) }),
    );
    expect(events.writeEventTx).toHaveBeenCalledTimes(1);
    expect(ticketUpdatedEmits()).toHaveLength(1);
    expect(outbox.enqueueTx).not.toHaveBeenCalled();
    expect(outbox.notifyEnqueued).not.toHaveBeenCalled();
  });

  it('[TKWAIT-R15] if the claim loses and the ticket is now CLOSED, the message is rejected and nothing is written', async () => {
    arrange('client', waitingTicket());
    tx.ticket.updateMany.mockResolvedValue({ count: 0 } as never);
    tx.ticket.findUnique.mockResolvedValue({ status: 'CLOSED' } as never);

    await expect(service.create(CHANNEL, CLIENT_USER, dto)).rejects.toMatchObject({
      code: 'TICKET_RESOLVED_READ_ONLY',
      statusCode: 403,
    });

    expect(tx.ticket.findUnique).toHaveBeenCalledWith({ where: { id: TICKET }, select: { status: true } });
    expect(tx.message.create).not.toHaveBeenCalled();
    expect(prisma.message.create).not.toHaveBeenCalled();
    expect(events.writeEventTx).not.toHaveBeenCalled();
    expect(outbox.enqueueTx).not.toHaveBeenCalled();
    expect(outbox.notifyEnqueued).not.toHaveBeenCalled();
    expect(eventEmitter.emit).not.toHaveBeenCalled();
  });

  it('[TKWAIT-R15] if the claim loses because staff already moved the ticket, the message is saved with no status change', async () => {
    arrange('client', waitingTicket());
    tx.ticket.updateMany.mockResolvedValue({ count: 0 } as never);
    tx.ticket.findUnique.mockResolvedValue({ status: 'IN_PROGRESS' } as never);

    const result = await service.create(CHANNEL, CLIENT_USER, dto);

    expect(result).toMatchObject({ id: MESSAGE });
    expect(tx.message.create).toHaveBeenCalledTimes(1);
    expect(events.writeEventTx).not.toHaveBeenCalled();
    expect(ticketUpdatedEmits()).toEqual([]);
    // Only the comment travels to Onnix: no STATUS_CHANGED for a change this reply did not make.
    expect(outbox.enqueueTx.mock.calls.map(([, input]) => input.eventType)).toEqual(['COMMENT_ADDED']);
  });

  it('[TKWAIT-R10] a client message on a ticket closed for client inactivity is rejected as read-only', async () => {
    arrange('client', waitingTicket({ status: 'CLOSED', closeReason: 'CLIENT_INACTIVITY', waitingSince: null }));

    await expect(service.create(CHANNEL, CLIENT_USER, dto)).rejects.toMatchObject({
      code: 'TICKET_RESOLVED_READ_ONLY',
      statusCode: 403,
    });

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.message.create).not.toHaveBeenCalled();
    expect(prisma.message.create).not.toHaveBeenCalled();
    expect(tx.ticket.updateMany).not.toHaveBeenCalled();
  });

  it('preserve: a staff message on a WAITING_CLIENT ticket keeps the wait', async () => {
    arrange('staff', waitingTicket());

    await service.create(CHANNEL, STAFF_USER, dto);

    expect(tx.ticket.updateMany).not.toHaveBeenCalled();
    expect(prisma.ticket.updateMany).not.toHaveBeenCalled();
    expect(events.writeEventTx).not.toHaveBeenCalled();
    expect(ticketUpdatedEmits()).toEqual([]);
    expect(tx.message.create).toHaveBeenCalledTimes(1);
    expect(outbox.enqueueTx.mock.calls.map(([, input]) => input.eventType)).toEqual(['COMMENT_ADDED']);
  });

  it('preserve: a client message on an IN_PROGRESS ticket is saved exactly as before', async () => {
    arrange('client', waitingTicket({ status: 'IN_PROGRESS', waitingSince: null }));

    const result = await service.create(CHANNEL, CLIENT_USER, dto);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    const [, options] = (prisma.$transaction as unknown as jest.Mock).mock.calls[0];
    expect(options).toEqual({ maxWait: 5_000, timeout: 15_000 });
    expect(tx.ticket.updateMany).not.toHaveBeenCalled();
    expect(tx.ticket.findUnique).not.toHaveBeenCalled();
    expect(tx.businessHoursConfig.findUnique).not.toHaveBeenCalled();
    expect(events.writeEventTx).not.toHaveBeenCalled();
    expect(tx.message.create).toHaveBeenCalledTimes(1);
    expect(outbox.enqueueTx.mock.calls).toEqual([
      [tx, { eventType: 'COMMENT_ADDED', aggregateId: TICKET, organizationId: ORG, payload: { ticketId: TICKET, messageId: MESSAGE } }],
    ]);
    expect(outbox.notifyEnqueued).toHaveBeenCalledTimes(1);
    expect(eventEmitter.emit.mock.calls.map(([name]) => name)).toEqual(['message.sent']);
    expect(result).toMatchObject({ id: MESSAGE, senderType: 'client' });
  });
});
