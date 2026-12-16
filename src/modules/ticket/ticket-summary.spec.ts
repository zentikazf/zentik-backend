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
import { ListTicketsQueryDto } from './dto/list-tickets-query.dto';

/**
 * Soporte (BC3) — `getTicketsSummary`: QUÉ le pide el resumen a la base. La cuenta en sí se prueba sin Prisma
 * en `ticket-summary.util.spec.ts`; la validación del rango, por HTTP en `ticket-summary.controller.e2e-spec.ts`.
 *
 * Prisma MOCKEADO: nunca toca una base. Jest corre con TZ=UTC, como Railway.
 */
describe('TicketService.getTicketsSummary — consultas del resumen de Soporte (BC3)', () => {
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
    prisma.ticket.findMany.mockResolvedValue([] as never);
    prisma.ticket.count.mockResolvedValue(9 as never);
    prisma.message.count.mockResolvedValue(41 as never);
  });

  const QUERY = {
    createdFrom: '2026-11-01',
    createdTo: '2026-11-30',
    clientId: 'client-1',
    status: 'RESOLVED',
    page: '3',
    limit: '5',
    sortBy: 'priority',
  };

  const NOVEMBER = { gte: new Date('2026-11-01T03:00:00.000Z'), lte: new Date('2026-12-01T02:59:59.999Z') };

  it('el universo es el where de la lista con el período y el estado; page, limit y orden no lo tocan', async () => {
    await service.getTicketsSummary(ORG, await parse(QUERY));

    expect(prisma.ticket.findMany).toHaveBeenCalledTimes(1);
    const args = prisma.ticket.findMany.mock.calls[0][0]!;
    expect(args.where).toEqual({ organizationId: ORG, clientId: 'client-1', status: 'RESOLVED', createdAt: NOVEMBER });
    expect(args).not.toHaveProperty('skip');
    expect(args).not.toHaveProperty('take');
    expect(args).not.toHaveProperty('include');
    expect(args.select).toBeDefined();
  });

  it('previousCreated: los mismos filtros en los 30 días de antes (02/10 al 31/10)', async () => {
    const summary = await service.getTicketsSummary(ORG, await parse(QUERY));

    expect(prisma.ticket.count).toHaveBeenCalledTimes(1);
    expect(prisma.ticket.count.mock.calls[0][0]!.where).toEqual({
      organizationId: ORG,
      clientId: 'client-1',
      status: 'RESOLVED',
      createdAt: { gte: new Date('2026-10-02T03:00:00.000Z'), lte: new Date('2026-11-01T02:59:59.999Z') },
    });
    expect(summary.totals.previousCreated).toBe(9);
  });

  it('messages: los mensajes de los canales de los tickets del universo', async () => {
    const summary = await service.getTicketsSummary(ORG, await parse(QUERY));

    expect(prisma.message.count).toHaveBeenCalledWith({
      where: { channel: { is: { ticket: { is: prisma.ticket.findMany.mock.calls[0][0]!.where } } } },
    });
    expect(summary.totals.messages).toBe(41);
  });

  it('devuelve el resumen de los tickets que trae la base', async () => {
    prisma.ticket.findMany.mockResolvedValue([
      {
        createdAt: new Date('2026-11-16T02:30:00.000Z'),
        status: 'RESOLVED',
        firstResponseAt: null,
        resolvedAt: null,
        responseDeadline: null,
        resolutionDeadline: null,
        slaResponseBreached: false,
        slaResolutionBreached: false,
        clientId: 'client-1',
        client: { name: 'Acme' },
        task: null,
      },
    ] as never);

    const summary = await service.getTicketsSummary(ORG, await parse(QUERY));

    expect(summary.period).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(summary.totals).toMatchObject({ created: 1, resolved: 1 });
    expect(summary.byDay).toHaveLength(30);
    expect(summary.byDay[14]).toEqual({ day: '2026-11-15', created: 1, resolved: 1, breached: 0, resolvedNotBreached: 1 });
    expect(summary.byClient).toEqual([{ clientId: 'client-1', name: 'Acme', count: 1 }]);
  });

  it('[TKWAIT-R11] reads closeReason, so a ticket closed for client inactivity is left out of the SLA counts and counted in closedByInactivity', async () => {
    prisma.ticket.findMany.mockResolvedValue([
      {
        createdAt: new Date('2026-11-16T12:00:00.000Z'),
        status: 'CLOSED',
        closeReason: 'CLIENT_INACTIVITY',
        firstResponseAt: null,
        resolvedAt: null,
        responseDeadline: new Date('2026-11-16T14:00:00.000Z'),
        resolutionDeadline: null,
        slaResponseBreached: true,
        slaResolutionBreached: false,
        clientId: 'client-1',
        client: { name: 'Acme' },
        task: null,
      },
    ] as never);

    const summary = await service.getTicketsSummary(ORG, await parse({ createdFrom: '2026-11-01', createdTo: '2026-11-30' }));

    expect(prisma.ticket.findMany.mock.calls[0][0]!.select).toMatchObject({ closeReason: true });
    expect(summary.totals).toMatchObject({ created: 1, withSla: 0, breached: 0, onTime: 0, closedByInactivity: 1 });
  });
});
