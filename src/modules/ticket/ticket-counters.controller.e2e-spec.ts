import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import { mockDeep } from 'jest-mock-extended';
import request from 'supertest';
import { TicketController } from './ticket.controller';
import { TicketService } from './ticket.service';
import { ListTicketsQueryDto } from './dto/list-tickets-query.dto';
import { AuthGuard } from '../auth/guards/auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AppConfigService } from '../../config/app.config';
import { GlobalExceptionFilter } from '../../common/filters/global-exception.filter';
import { UnauthorizedException } from '../../common/filters/app-exception';
import { AuthenticatedUser } from '../../common/interfaces/request.interface';

/**
 * #80 B (R5.4, R5.5, R6.5; caso 4 de R9.1) — `GET /organizations/:orgId/tickets/counters` por HTTP.
 *
 * Molde de `sync-admin.controller.e2e-spec.ts`: SIN DB. El AuthGuard real depende de Prisma; acá lo
 * reemplaza un guard falso que deja en `request.user` lo mismo que el real: un miembro de la org de la URL,
 * con su rol en esa org y su `clientId`. El ValidationPipe y el GlobalExceptionFilter son los de main.ts.
 * El service va mockeado: lo que se prueba es quién llega a consultarlo.
 */
class FakeAuthGuard implements CanActivate {
  static user: AuthenticatedUser | null = null;

  canActivate(ctx: ExecutionContext): boolean {
    if (!FakeAuthGuard.user) {
      throw new UnauthorizedException('No autenticado');
    }
    ctx.switchToHttp().getRequest().user = FakeAuthGuard.user;
    return true;
  }
}

const ORG = 'org-1';
const URL = `/organizations/${ORG}/tickets/counters`;

function member(overrides: Partial<AuthenticatedUser>): AuthenticatedUser {
  return {
    id: 'user-1',
    email: 'usuario@zentik.test',
    name: 'Usuario',
    organizationId: ORG,
    organizationIds: [ORG],
    clientId: null,
    roleName: 'Soporte',
    permissions: ['read:projects', 'read:tasks', 'manage:time-entries', 'manage:chat'],
    ...overrides,
  };
}

const SOPORTE = member({});
/** El usuario principal de un cliente: rol Cliente en la org, sin `clientId` propio. */
const ROL_CLIENTE = member({
  id: 'user-cliente',
  roleName: 'Cliente',
  permissions: ['read:projects', 'read:tasks'],
});
/** Un subusuario del portal: tiene `clientId`. */
const PORTAL = member({ id: 'user-portal', clientId: 'client-1', roleName: 'Cliente' });
/** Un usuario de portal con un rol de equipo (dato raro, pero posible): igual queda afuera. */
const PORTAL_OTRO_ROL = member({ id: 'user-portal-2', clientId: 'client-1', roleName: 'Developer' });
/**
 * Un usuario sin ninguna membresía. El AuthGuard real lo deja pasar en cualquier `:orgId`, sin rol y sin
 * permisos (modo `sin-membership`, auth.guard.ts:286-288); es lo que deja en `request.user`.
 */
const SIN_ORG = member({
  id: 'user-sin-org',
  organizationId: undefined,
  organizationIds: [],
  roleName: undefined,
  permissions: [],
});

const COUNTERS = {
  total: 3,
  unassigned: 1,
  assigned: 2,
  byClient: [{ clientId: 'client-1', name: 'Acme', count: 3 }],
  byAssignee: [{ userId: 'user-1', name: 'Ana', image: null, count: 2 }],
};

describe('GET /organizations/:orgId/tickets/counters (e2e, #80)', () => {
  let app: INestApplication;
  const ticketService = mockDeep<TicketService>();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [TicketController],
      providers: [{ provide: TicketService, useValue: ticketService }],
    })
      .overrideGuard(AuthGuard)
      .useValue(new FakeAuthGuard())
      // Lo usan otras rutas del controller (no esta); depende de Prisma.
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
    FakeAuthGuard.user = SOPORTE;
    ticketService.getTicketCounters.mockReset();
    ticketService.getTicketCounters.mockResolvedValue(COUNTERS);
  });

  it('R5.4: la ruta está detrás del AuthGuard de la clase (miembro de :orgId, como la lista)', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, TicketController)).toContain(AuthGuard);
  });

  it('401 sin sesión, sin consultar los tickets', async () => {
    FakeAuthGuard.user = null;

    const res = await request(app.getHttpServer()).get(URL);

    expect(res.status).toBe(401);
    expect(ticketService.getTicketCounters).not.toHaveBeenCalled();
  });

  it.each([
    ['R5.5', 'un usuario de portal', PORTAL],
    ['R5.5', 'un usuario de portal aunque su rol no sea Cliente', PORTAL_OTRO_ROL],
    ['R5.5', 'el rol Cliente de la org', ROL_CLIENTE],
    ['R5.4', 'un usuario sin rol en la org (sin ninguna membresía)', SIN_ORG],
  ])('%s: 403 para %s, sin consultar los tickets', async (_r, _caso, user) => {
    FakeAuthGuard.user = user;

    const res = await request(app.getHttpServer()).get(URL);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(ticketService.getTicketCounters).not.toHaveBeenCalled();
  });

  it('200 al rol Soporte: devuelve los cinco contadores de la org de la URL con los filtros del pedido', async () => {
    const res = await request(app.getHttpServer())
      .get(URL)
      .query({ search: 'factura', clientId: 'client-1', status: 'RESOLVED' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual(COUNTERS);
    expect(ticketService.getTicketCounters).toHaveBeenCalledTimes(1);
    const [orgId, query] = ticketService.getTicketCounters.mock.calls[0];
    expect(orgId).toBe(ORG);
    expect(query).toBeInstanceOf(ListTicketsQueryDto);
    expect(query).toMatchObject({ search: 'factura', clientId: 'client-1' });
  });

  it('R6.5: 400 con assignment=OTRO, sin consultar los tickets', async () => {
    const res = await request(app.getHttpServer()).get(URL).query({ assignment: 'OTRO' });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toEqual(['assignment debe ser UNASSIGNED o ASSIGNED']);
    expect(ticketService.getTicketCounters).not.toHaveBeenCalled();
  });
});
