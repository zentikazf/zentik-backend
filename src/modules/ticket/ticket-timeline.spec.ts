import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { TicketService } from './ticket.service';
import { TicketController } from './ticket.controller';
import { TicketEventsService } from './ticket-events.service';
import { PrismaService } from '../../database/prisma.service';
import { AppConfigService } from '../../config/app.config';
import { OutboxService } from '../sync/outbox.service';
import { TaskHoursGuardService } from '../task/task-hours-guard.service';
import { SlaResolverService } from '../sla/sla-resolver.service';
import { TicketClassificationGuardService } from './ticket-classification-guard.service';
import { AuthenticatedUser } from '../../common/interfaces/request.interface';

/**
 * Timeline del ticket y notas internas importadas de OSD (spec osd-notas-entrantes, OSDN-R13, R14).
 *
 * Prisma MOCKEADO; `TicketEventsService` es el real, para que el filtro se vea en la query.
 */
describe('Timeline del ticket — notas importadas de OSD', () => {
  const TICKET = 'ticket-1';
  let prisma: DeepMockProxy<PrismaService>;
  let service: TicketService;

  const user = (clientId: string | null, roleName?: string): AuthenticatedUser =>
    ({ id: 'u1', email: 'u1@test.local', name: 'U1', organizationIds: ['org-1'], clientId, roleName }) as AuthenticatedUser;
  const query = () => prisma.ticketEvent.findMany.mock.calls[0][0]!;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    service = new TicketService(
      prisma,
      mockDeep<EventEmitter2>(),
      new TicketEventsService(prisma),
      mockDeep<AppConfigService>(),
      mockDeep<OutboxService>(),
      mockDeep<TaskHoursGuardService>(),
      mockDeep<SlaResolverService>(),
      mockDeep<TicketClassificationGuardService>(),
    );
    prisma.ticket.findUnique.mockResolvedValue({ id: TICKET } as never);
    prisma.ticketEvent.findMany.mockResolvedValue([]);
  });

  it('[OSDN-R13] a un usuario cliente no le llegan las notas importadas de OSD', async () => {
    await service.getTicketEvents(TICKET, user('client-1'));

    expect(query().where).toEqual({ ticketId: TICKET, externalId: null });
  });

  it('[OSDN-R13] un usuario con el rol Cliente y sin clientId tampoco recibe las notas importadas', async () => {
    await service.getTicketEvents(TICKET, user(null, 'Cliente'));

    expect(query().where).toEqual({ ticketId: TICKET, externalId: null });
  });

  it('[OSDN-R14] un usuario del equipo recibe todos los eventos, notas importadas incluidas, del mas nuevo al mas viejo', async () => {
    await service.getTicketEvents(TICKET, user(null, 'Owner'));

    expect(query().where).toEqual({ ticketId: TICKET });
    expect(query().orderBy).toEqual({ createdAt: 'desc' });
  });

  it('[OSDN-R13] el endpoint pasa el usuario autenticado al servicio', async () => {
    const ticketService = mockDeep<TicketService>();
    const caller = user('client-1');

    await new TicketController(ticketService).getTicketEvents(TICKET, caller);

    expect(ticketService.getTicketEvents).toHaveBeenCalledWith(TICKET, caller);
  });

  it('un ticket que no existe sigue respondiendo 404', async () => {
    prisma.ticket.findUnique.mockResolvedValue(null);

    await expect(service.getTicketEvents(TICKET, user(null))).rejects.toMatchObject({
      code: 'TICKET_NOT_FOUND',
    });
    expect(prisma.ticketEvent.findMany).not.toHaveBeenCalled();
  });
});
