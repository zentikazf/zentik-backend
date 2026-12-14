import { ValidationPipe } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DeepMockProxy, mockDeep } from 'jest-mock-extended';
import { PrismaService } from '../../database/prisma.service';
import { AppConfigService } from '../../config/app.config';
import { OutboxService } from '../sync/outbox.service';
import { SlaResolverService } from '../sla/sla-resolver.service';
import { TaskHoursGuardService } from '../task/task-hours-guard.service';
import { TicketClassificationGuardService } from './ticket-classification-guard.service';
import { TicketEventsService } from './ticket-events.service';
import { TicketService } from './ticket.service';
import { TicketController } from './ticket.controller';
import { ListTicketsQueryDto } from './dto/list-tickets-query.dto';

/**
 * Soporte (BC2) — `getTicketStats`: los totales por estado de las pestañas de la bandeja, ahora con los
 * filtros de la lista. Todos menos `status`: las pestañas SON el estado.
 *
 * Prisma MOCKEADO: estos tests fijan QUÉ se le pide a la base.
 */
describe('TicketService.getTicketStats — totales por estado con filtros (Soporte BC2)', () => {
  const ORG = 'org-1';

  let prisma: DeepMockProxy<PrismaService>;
  let service: TicketService;

  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  });

  function parse(raw: Record<string, string>): Promise<ListTicketsQueryDto> {
    return pipe.transform(raw, { type: 'query', metatype: ListTicketsQueryDto }) as Promise<ListTicketsQueryDto>;
  }

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    service = new TicketService(
      prisma,
      mockDeep<EventEmitter2>(),
      mockDeep<TicketEventsService>(),
      mockDeep<AppConfigService>(),
      mockDeep<OutboxService>(),
      mockDeep<TaskHoursGuardService>(),
      mockDeep<SlaResolverService>(),
      mockDeep<TicketClassificationGuardService>(),
    );
    prisma.ticket.groupBy.mockResolvedValue([] as never);
  });

  it('sin parámetros le pide a la base lo mismo que antes: un groupBy por estado sobre { organizationId }', async () => {
    await service.getTicketStats(ORG);
    await service.getTicketStats(ORG, await parse({}));

    for (const [args] of prisma.ticket.groupBy.mock.calls) {
      expect(args).toEqual({ by: ['status'], where: { organizationId: ORG }, _count: { _all: true } });
    }
    expect(prisma.ticket.groupBy).toHaveBeenCalledTimes(2);
  });

  it('con cliente, período y status=RESOLVED: aplica el cliente y el período, y NO el estado', async () => {
    await service.getTicketStats(
      ORG,
      await parse({ clientId: 'client-1', createdFrom: '2026-11-01', createdTo: '2026-11-30', status: 'RESOLVED' }),
    );

    const where = prisma.ticket.groupBy.mock.calls[0][0].where;
    expect(where).toEqual({
      organizationId: ORG,
      clientId: 'client-1',
      createdAt: { gte: new Date('2026-11-01T03:00:00.000Z'), lte: new Date('2026-12-01T02:59:59.999Z') },
    });
    expect(where).not.toHaveProperty('status');
  });

  it('la respuesta no cambia: cada estado con su cantidad, los que faltan en cero, y el total', async () => {
    prisma.ticket.groupBy.mockResolvedValue([
      { status: 'OPEN', _count: { _all: 2 } },
      { status: 'RESOLVED', _count: { _all: 3 } },
    ] as never);

    expect(await service.getTicketStats(ORG, await parse({ clientId: 'client-1' }))).toEqual({
      OPEN: 2,
      IN_PROGRESS: 0,
      IN_REVIEW: 0,
      RESOLVED: 3,
      CLOSED: 0,
      WAITING_CLIENT: 0,
      TOTAL: 5,
    });
  });

  it('el controller le pasa los filtros del pedido al service', async () => {
    const ticketService = mockDeep<TicketService>();
    const query = await parse({ clientId: 'client-1', createdFrom: '2026-11-01' });

    await new TicketController(ticketService).getTicketStats(ORG, query);

    expect(ticketService.getTicketStats).toHaveBeenCalledWith(ORG, query);
  });
});
