import { CanActivate, ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { DeepMockProxy, mockDeep } from 'jest-mock-extended';
import request from 'supertest';
import { PrismaService } from '../../database/prisma.service';
import { TicketController } from './ticket.controller';
import { TicketService } from './ticket.service';
import { TicketEventsService } from './ticket-events.service';
import { TicketClassificationGuardService } from './ticket-classification-guard.service';
import { AuthGuard } from '../auth/guards/auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { OutboxService } from '../sync/outbox.service';
import { SlaResolverService } from '../sla/sla-resolver.service';
import { TaskHoursGuardService } from '../task/task-hours-guard.service';
import { AppConfigService } from '../../config/app.config';
import { GlobalExceptionFilter } from '../../common/filters/global-exception.filter';
import { AuthenticatedUser } from '../../common/interfaces/request.interface';

/**
 * Soporte (BC2, BC3) — `GET /organizations/:orgId/tickets/summary` y `.../tickets/stats` por HTTP.
 *
 * Molde de `ticket-counters.controller.e2e-spec.ts`: SIN DB. El AuthGuard real depende de Prisma; acá lo
 * reemplaza un guard falso que deja en `request.user` un miembro de la org. El PermissionsGuard es el REAL
 * (solo lee los permisos del usuario). El ValidationPipe y el GlobalExceptionFilter son los de main.ts. El
 * TicketService es el real, con Prisma mockeado: así la validación del rango corre de verdad.
 */
class FakeAuthGuard implements CanActivate {
  static user: AuthenticatedUser;

  canActivate(ctx: ExecutionContext): boolean {
    ctx.switchToHttp().getRequest().user = FakeAuthGuard.user;
    return true;
  }
}

const ORG = 'org-1';
const SUMMARY_URL = `/organizations/${ORG}/tickets/summary`;
const STATS_URL = `/organizations/${ORG}/tickets/stats`;

function member(overrides: Partial<AuthenticatedUser>): AuthenticatedUser {
  return {
    id: 'user-1',
    email: 'usuario@zentik.test',
    name: 'Usuario',
    organizationId: ORG,
    organizationIds: [ORG],
    clientId: null,
    roleName: 'Project Manager',
    permissions: ['manage:projects', 'read:tasks'],
    ...overrides,
  };
}

/** Cupo 1: quien hoy tiene `manage:projects`. */
const GERENTE = member({});
/** Un rol de equipo sin `manage:projects`: ve la bandeja, no el resumen. */
const SOPORTE = member({
  id: 'user-soporte',
  roleName: 'Soporte',
  permissions: ['read:projects', 'read:tasks', 'manage:time-entries', 'manage:chat'],
});

describe('Soporte — resumen y totales por estado por HTTP (BC2, BC3)', () => {
  let app: INestApplication;
  let prisma: DeepMockProxy<PrismaService>;

  beforeAll(async () => {
    prisma = mockDeep<PrismaService>();
    const ticketService = new TicketService(
      prisma,
      mockDeep<EventEmitter2>(),
      mockDeep<TicketEventsService>(),
      mockDeep<AppConfigService>(),
      mockDeep<OutboxService>(),
      mockDeep<TaskHoursGuardService>(),
      mockDeep<SlaResolverService>(),
      mockDeep<TicketClassificationGuardService>(),
    );
    const moduleRef = await Test.createTestingModule({
      controllers: [TicketController],
      providers: [{ provide: TicketService, useValue: ticketService }],
    })
      .overrideGuard(AuthGuard)
      .useValue(new FakeAuthGuard())
      // Lo usan otras rutas del controller (no estas); depende de Prisma.
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    // La MISMA configuración que main.ts: sin ella el DTO sería decorativo.
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter({ isProduction: false } as AppConfigService));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    FakeAuthGuard.user = GERENTE;
    prisma.ticket.findMany.mockResolvedValue([] as never);
    prisma.ticket.count.mockResolvedValue(0 as never);
    prisma.message.count.mockResolvedValue(0 as never);
    prisma.ticket.groupBy.mockResolvedValue([] as never);
  });

  /** Ninguna consulta de tickets ni de mensajes: el pedido se cortó antes de la base. */
  function expectNoQueries(): void {
    expect(prisma.ticket.findMany).not.toHaveBeenCalled();
    expect(prisma.ticket.count).not.toHaveBeenCalled();
    expect(prisma.message.count).not.toHaveBeenCalled();
  }

  describe('GET .../tickets/summary', () => {
    it('200 a quien tiene manage:projects: la ruta llega al resumen (no a la lista) con el período del pedido', async () => {
      const res = await request(app.getHttpServer())
        .get(SUMMARY_URL)
        .query({ createdFrom: '2026-11-01', createdTo: '2026-11-30', clientId: 'client-1' });

      expect(res.status).toBe(200);
      expect(res.body.period).toEqual({ from: '2026-11-01', to: '2026-11-30' });
      expect(res.body.byDay).toHaveLength(30);
      expect(res.body).not.toHaveProperty('data');
      expect(prisma.ticket.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.ticket.findMany.mock.calls[0][0]!.where).toMatchObject({
        organizationId: ORG,
        clientId: 'client-1',
      });
    });

    it('200 con un rango de 366 días, el máximo', async () => {
      const res = await request(app.getHttpServer())
        .get(SUMMARY_URL)
        .query({ createdFrom: '2026-01-01', createdTo: '2027-01-01' });

      expect(res.status).toBe(200);
      expect(res.body.byDay).toHaveLength(366);
    });

    it('403 a un usuario sin manage:projects, sin consultar los tickets', async () => {
      FakeAuthGuard.user = SOPORTE;

      const res = await request(app.getHttpServer())
        .get(SUMMARY_URL)
        .query({ createdFrom: '2026-11-01', createdTo: '2026-11-30' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
      expectNoQueries();
    });

    it.each([
      ['sin fechas', {}, 'DATE_RANGE_REQUIRED'],
      ['solo con createdFrom', { createdFrom: '2026-11-01' }, 'DATE_RANGE_REQUIRED'],
      ['solo con createdTo', { createdTo: '2026-11-30' }, 'DATE_RANGE_REQUIRED'],
      ['con un ISO en vez de YYYY-MM-DD', { createdFrom: '2026-11-01T00:00:00.000Z', createdTo: '2026-11-30' }, 'INVALID_DATE'],
      ['con una fecha que no existe', { createdFrom: '2026-02-30', createdTo: '2026-03-05' }, 'INVALID_DATE'],
      ['con "Desde" posterior a "Hasta"', { createdFrom: '2026-11-30', createdTo: '2026-11-01' }, 'INVALID_DATE_RANGE'],
      ['con más de 366 días', { createdFrom: '2026-01-01', createdTo: '2027-01-02' }, 'DATE_RANGE_TOO_LONG'],
    ])('400 %s (%j → %s), sin consultar los tickets', async (_caso, query, code) => {
      const res = await request(app.getHttpServer()).get(SUMMARY_URL).query(query);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(code);
      expectNoQueries();
    });
  });

  describe('GET .../tickets/stats', () => {
    it('sin parámetros cuenta sobre toda la org, como antes', async () => {
      const res = await request(app.getHttpServer()).get(STATS_URL);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ OPEN: 0, IN_PROGRESS: 0, IN_REVIEW: 0, RESOLVED: 0, CLOSED: 0, WAITING_CLIENT: 0, TOTAL: 0 });
      expect(prisma.ticket.groupBy.mock.calls[0][0].where).toEqual({ organizationId: ORG });
    });

    it('con filtros los aplica, menos el estado', async () => {
      const res = await request(app.getHttpServer())
        .get(STATS_URL)
        .query({ clientId: 'client-1', status: 'RESOLVED' });

      expect(res.status).toBe(200);
      expect(prisma.ticket.groupBy.mock.calls[0][0].where).toEqual({ organizationId: ORG, clientId: 'client-1' });
    });

    // ISO-8601 que `new Date()` no entiende: antes llegaba a Prisma como Invalid Date y salía 500 + Sentry.
    it.each(['2026-W01', '20261101', '2026-335'])(
      '400 con createdFrom=%s, sin consultar los tickets',
      async (createdFrom) => {
        const res = await request(app.getHttpServer()).get(STATS_URL).query({ createdFrom });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('BAD_REQUEST');
        expect(res.body.error.message).toEqual([
          'createdFrom debe tener el formato YYYY-MM-DD, con hora ISO opcional',
        ]);
        expect(prisma.ticket.groupBy).not.toHaveBeenCalled();
      },
    );

    it('200 con createdFrom ISO con hora y zona: filtra desde ese instante', async () => {
      const res = await request(app.getHttpServer())
        .get(STATS_URL)
        .query({ createdFrom: '2026-11-01T10:00:00-03:00' });

      expect(res.status).toBe(200);
      expect(prisma.ticket.groupBy.mock.calls[0][0].where).toEqual({
        organizationId: ORG,
        createdAt: { gte: new Date('2026-11-01T13:00:00.000Z') },
      });
    });
  });
});
