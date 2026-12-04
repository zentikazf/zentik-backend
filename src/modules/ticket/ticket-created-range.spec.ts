import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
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
 * Soporte (BC1) — `createdFrom` / `createdTo`: el período de ingreso de los tickets.
 *
 * Se arma en `buildOrgTicketsWhere`, así que la lista, los contadores, el CSV, los totales por estado y el
 * resumen lo aceptan igual. Los parámetros pasan por un `ValidationPipe` con la configuración de main.ts.
 *
 * Prisma MOCKEADO: nunca toca una base. Jest corre con TZ=UTC, como Railway.
 */
describe('TicketService — período de ingreso createdFrom / createdTo (Soporte BC1)', () => {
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

  async function whereOf(raw: Record<string, string>): Promise<Prisma.TicketWhereInput> {
    return service['buildOrgTicketsWhere'](ORG, await parse(raw));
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
  });

  it("'YYYY-MM-DD' son días de Paraguay y el último entra entero: del 01/11 a las 00:00 al 30/11 a las 23:59:59.999", async () => {
    expect((await whereOf({ createdFrom: '2026-11-01', createdTo: '2026-11-30' })).createdAt).toEqual({
      gte: new Date('2026-11-01T03:00:00.000Z'),
      lte: new Date('2026-12-01T02:59:59.999Z'),
    });
  });

  it('con un solo borde filtra solo por ese borde', async () => {
    expect((await whereOf({ createdFrom: '2026-07-15' })).createdAt).toEqual({
      gte: new Date('2026-07-15T03:00:00.000Z'),
    });
    expect((await whereOf({ createdTo: '2026-07-15' })).createdAt).toEqual({
      lte: new Date('2026-07-16T02:59:59.999Z'),
    });
  });

  it('un ISO completo se toma tal cual, como resolvedFrom / resolvedTo', async () => {
    expect(
      (await whereOf({ createdFrom: '2026-07-01T00:00:00.000Z', createdTo: '2026-07-31T23:59:59.999Z' })).createdAt,
    ).toEqual({ gte: new Date('2026-07-01T00:00:00.000Z'), lte: new Date('2026-07-31T23:59:59.999Z') });
  });

  it('un valor que no es fecha es 400 con un mensaje claro: falla la fecha y también el formato', async () => {
    const err = await parse({ createdFrom: 'ayer', createdTo: 'mañana' }).then(
      () => null,
      (e: unknown) => e,
    );

    expect(err).toBeInstanceOf(BadRequestException);
    expect(((err as BadRequestException).getResponse() as { message: unknown }).message).toEqual([
      'createdFrom debe tener el formato YYYY-MM-DD, con hora ISO opcional',
      'createdFrom debe ser una fecha ISO valida',
      'createdTo debe tener el formato YYYY-MM-DD, con hora ISO opcional',
      'createdTo debe ser una fecha ISO valida',
    ]);
  });

  /**
   * `@IsDateString` acepta formas ISO-8601 que `new Date()` no entiende (semana, sin guiones, día del año):
   * llegaban a Prisma como Invalid Date y salían como 500 + Sentry. El DTO las corta con 400.
   */
  it.each(['2026-W01', '20261101', '2026-335'])(
    "'%s' es ISO-8601 pero no YYYY-MM-DD: 400 con un mensaje claro, sin llegar a la base",
    async (value) => {
      const err = await parse({ createdFrom: value, createdTo: value }).then(
        () => null,
        (e: unknown) => e,
      );

      expect(err).toBeInstanceOf(BadRequestException);
      expect(((err as BadRequestException).getResponse() as { message: unknown }).message).toEqual([
        'createdFrom debe tener el formato YYYY-MM-DD, con hora ISO opcional',
        'createdTo debe tener el formato YYYY-MM-DD, con hora ISO opcional',
      ]);
    },
  );

  it.each([
    ['2026-11-01', '2026-11-30', new Date('2026-11-01T03:00:00.000Z'), new Date('2026-12-01T02:59:59.999Z')],
    [
      '2026-11-01T10:00:00-03:00',
      '2026-11-30T18:30:00-03:00',
      new Date('2026-11-01T13:00:00.000Z'),
      new Date('2026-11-30T21:30:00.000Z'),
    ],
  ])('%s → %s sigue pasando la validación y filtra igual', async (createdFrom, createdTo, gte, lte) => {
    expect((await whereOf({ createdFrom, createdTo })).createdAt).toEqual({ gte, lte });
  });

  it('sin los parámetros el where es el mismo de antes: sin clave createdAt', async () => {
    expect(await whereOf({ clientId: 'client-1' })).toEqual({ organizationId: ORG, clientId: 'client-1' });
  });

  it('los contadores de la bandeja aplican el período', async () => {
    prisma.ticket.count.mockResolvedValue(0 as never);
    prisma.ticket.groupBy.mockResolvedValue([] as never);
    prisma.taskAssignment.groupBy.mockResolvedValue([] as never);
    prisma.client.findMany.mockResolvedValue([] as never);
    prisma.user.findMany.mockResolvedValue([] as never);

    await service.getTicketCounters(ORG, await parse({ createdFrom: '2026-11-01', createdTo: '2026-11-30' }));

    const period = { gte: new Date('2026-11-01T03:00:00.000Z'), lte: new Date('2026-12-01T02:59:59.999Z') };
    for (const [args] of prisma.ticket.count.mock.calls) {
      expect(args!.where!.createdAt).toEqual(period);
    }
    expect(prisma.ticket.groupBy.mock.calls[0][0].where!.createdAt).toEqual(period);
  });

  it('el CSV aplica el período', async () => {
    prisma.ticket.findMany.mockResolvedValue([] as never);

    await service.exportTicketsCsv(ORG, await parse({ createdFrom: '2026-11-01', createdTo: '2026-11-30' }));

    expect(prisma.ticket.findMany.mock.calls[0][0]!.where!.createdAt).toEqual({
      gte: new Date('2026-11-01T03:00:00.000Z'),
      lte: new Date('2026-12-01T02:59:59.999Z'),
    });
  });
});
