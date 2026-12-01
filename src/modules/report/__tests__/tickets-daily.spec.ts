import 'reflect-metadata';
import { CanActivate, ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import request from 'supertest';
import { PrismaService } from '../../../database/prisma.service';
import { AppException } from '../../../common/filters/app-exception';
import { GlobalExceptionFilter } from '../../../common/filters';
import { TransformInterceptor } from '../../../common/interceptors';
import { AppConfigService } from '../../../config/app.config';
import { AuthGuard } from '../../auth/guards';
import { MetricsAggregator, ReportService } from '../report.service';
import { ReportController } from '../report.controller';
import { TicketsDailyQueryDto } from '../dto/tickets-daily-query.dto';

/**
 * #76 — Reporte de tickets ingresados por día por cliente.
 *
 * Prisma mockeado: NUNCA toca DATABASE_URL. Jest corre con TZ=UTC (`jest.config.ts`), como Railway, así
 * que el corte del día tiene que salir de la hora de Asunción y no de la del proceso. Las fechas del borde
 * son de julio: es invierno, donde una tzdata vieja daría UTC−4 (R6.2).
 */

/** Fila de `ticket.findMany` con el `select` del reporte. */
function ticket(clientId: string, clientName: string, createdAt: string) {
  return { clientId, createdAt: new Date(createdAt), client: { name: clientName } };
}

describe('ReportService.getTicketsDaily (#76 R1, R5.1)', () => {
  const ORG_ID = 'org-1';
  let prisma: DeepMockProxy<PrismaService>;
  let service: ReportService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    service = new ReportService(prisma, new MetricsAggregator(prisma));
  });

  it('R1.3 / R5.1.1 — corta el día en hora de Asunción: 02:30Z del 16/07 cuenta el 15/07 y 03:30Z cuenta el 16/07', async () => {
    prisma.ticket.findMany.mockResolvedValue([
      ticket('c-1', 'Cliente Uno', '2026-07-16T02:30:00Z'), // 15/07 23:30 en Asunción
      ticket('c-1', 'Cliente Uno', '2026-07-16T03:30:00Z'), // 16/07 00:30
      ticket('c-1', 'Cliente Uno', '2026-07-15T02:30:00Z'), // 14/07 23:30: entra en la ventana ancha, no en el rango
    ] as never);

    const report = await service.getTicketsDaily(ORG_ID, '2026-07-15', '2026-07-16');

    expect(report.days).toEqual(['2026-07-15', '2026-07-16']);
    expect(report.rows).toEqual([
      { clientId: 'c-1', clientName: 'Cliente Uno', counts: [1, 1], total: 2 },
    ]);
    expect(report.totals).toEqual([1, 1]);
    expect(report.grandTotal).toBe(2);
  });

  it('R1.6 / R5.1.2 — todos los días del rango con sus ceros, filas por total desc y después por nombre, totales por día y general', async () => {
    prisma.ticket.findMany.mockResolvedValue([
      ticket('c-zeta', 'Zeta', '2026-11-05T15:00:00Z'),
      ticket('c-beta', 'Beta', '2026-11-01T12:00:00Z'),
      ticket('c-omega', 'Omega', '2026-10-31T12:00:00Z'), // 31/10 en Asunción: fuera del rango
      ticket('c-alamo', 'Álamo', '2026-11-03T13:00:00Z'),
      ticket('c-beta', 'Beta', '2026-11-01T20:00:00Z'),
      ticket('c-beta', 'Beta', '2026-11-04T14:00:00Z'),
    ] as never);

    const report = await service.getTicketsDaily(ORG_ID, '2026-11-01', '2026-11-05');

    expect(report).toEqual({
      from: '2026-11-01',
      to: '2026-11-05',
      days: ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05'],
      rows: [
        { clientId: 'c-beta', clientName: 'Beta', counts: [2, 0, 0, 1, 0], total: 3 },
        // Empate en 1: por nombre, y "Álamo" va antes que "Zeta" (orden alfabético, no de código).
        { clientId: 'c-alamo', clientName: 'Álamo', counts: [0, 0, 1, 0, 0], total: 1 },
        { clientId: 'c-zeta', clientName: 'Zeta', counts: [0, 0, 0, 0, 1], total: 1 },
      ],
      totals: [2, 0, 1, 1, 1],
      grandTotal: 5,
    });
  });

  it('R1.4 / R1.5 / R5.1.3 — consulta solo la organización del parámetro, sin filtrar estado ni categoría, con la ventana UTC ancha', async () => {
    prisma.ticket.findMany.mockResolvedValue([] as never);

    const report = await service.getTicketsDaily(ORG_ID, '2026-07-15', '2026-07-16');

    expect(prisma.ticket.findMany).toHaveBeenCalledWith({
      where: {
        organizationId: ORG_ID,
        // [from − 1 día, to + 2 días) en UTC: cubre el día de Asunción entero (D2).
        createdAt: {
          gte: new Date('2026-07-14T00:00:00.000Z'),
          lt: new Date('2026-07-18T00:00:00.000Z'),
        },
      },
      select: { clientId: true, createdAt: true, client: { select: { name: true } } },
    });
    // Sin tickets en el rango: ningún cliente aparece, pero los días siguen ahí.
    expect(report).toEqual({
      from: '2026-07-15',
      to: '2026-07-16',
      days: ['2026-07-15', '2026-07-16'],
      rows: [],
      totals: [0, 0],
      grandTotal: 0,
    });
  });

  it.each([
    { caso: 'una fecha que no existe', from: '2026-02-30', to: '2026-03-05', code: 'INVALID_DATE' },
    { caso: 'from posterior a to', from: '2026-07-16', to: '2026-07-15', code: 'INVALID_DATE_RANGE' },
    { caso: 'un rango de 367 días', from: '2026-01-01', to: '2027-01-02', code: 'DATE_RANGE_TOO_LONG' },
  ])('R1.2 / R5.1.4 — $caso da 400 con código $code y no consulta', async ({ from, to, code }) => {
    const error = await service.getTicketsDaily(ORG_ID, from, to).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AppException);
    expect(error).toMatchObject({ statusCode: 400, code });
    expect(prisma.ticket.findMany).not.toHaveBeenCalled();
  });

  it('R1.2 — 366 días es el máximo permitido', async () => {
    prisma.ticket.findMany.mockResolvedValue([] as never);

    const report = await service.getTicketsDaily(ORG_ID, '2026-01-01', '2027-01-01');

    expect(report.days).toHaveLength(366);
  });
});

describe('TicketsDailyQueryDto — formato (#76 R1.2, R5.1.4)', () => {
  it.each([
    { caso: 'sin from', query: { to: '2026-07-31' } },
    { caso: 'sin to', query: { from: '2026-07-01' } },
    { caso: 'from sin ceros', query: { from: '2026-7-1', to: '2026-07-31' } },
    { caso: 'to con hora', query: { from: '2026-07-01', to: '2026-07-31T00:00:00Z' } },
  ])('R1.2 / R5.1.4 — $caso no pasa la validación (400 del ValidationPipe)', async ({ query }) => {
    const errors = await validate(plainToInstance(TicketsDailyQueryDto, query));

    expect(errors).not.toHaveLength(0);
  });

  it('R1.2 — from y to con formato YYYY-MM-DD pasan', async () => {
    const errors = await validate(
      plainToInstance(TicketsDailyQueryDto, { from: '2026-07-01', to: '2026-07-31' }),
    );

    expect(errors).toHaveLength(0);
  });
});

describe('ReportService.exportTicketsDailyCsv (#76 R2.2, R5.3)', () => {
  it('R2.2 / R5.3 — BOM, CRLF, encabezado, una fila por cliente en el orden del reporte, fila Total y un nombre con coma y comillas escapado', async () => {
    const prisma = mockDeep<PrismaService>();
    const service = new ReportService(prisma, new MetricsAggregator(prisma));
    prisma.ticket.findMany.mockResolvedValue([
      ticket('c-acme', 'Acme', '2026-11-02T12:00:00Z'),
      ticket('c-sol', 'Soluciones "Rápidas", S.A.', '2026-11-01T12:00:00Z'),
      ticket('c-sol', 'Soluciones "Rápidas", S.A.', '2026-11-02T12:00:00Z'),
    ] as never);

    const csv = await service.exportTicketsDailyCsv('org-1', '2026-11-01', '2026-11-02');

    // BOM UTF-8: sin él, Excel no lee bien las tildes.
    expect([...csv.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    // Coma como separador y CRLF entre filas, sin CRLF al final: el formato del export de tickets.
    expect(csv.subarray(3).toString('utf8').split('\r\n')).toEqual([
      'Cliente,2026-11-01,2026-11-02,Total',
      '"Soluciones ""Rápidas"", S.A.",1,1,2',
      'Acme,0,1,1',
      'Total,1,2,3',
    ]);
  });
});

/**
 * HTTP real con el harness de `chat-member-permissions.spec.ts`: controller, `PermissionsGuard` y servicio
 * reales, Prisma mockeado. Solo se reemplaza `AuthGuard` por un stub que deja al usuario ya autenticado; en
 * producción ese guard incluye el candado de tenencia de #69.
 *
 * El `read:projects` de la clase lo tienen los usuarios del portal (rol "Cliente"): los dos endpoints
 * declaran `manage:projects` de método, que reemplaza al de la clase (`getAllAndOverride`).
 */
describe('Reporte de tickets por día — HTTP (#76 R1.1, R2.1, R2.3, R5.2)', () => {
  const ORG_ID = 'org-1';
  const RANGO = 'from=2026-11-01&to=2026-11-30';
  const JSON_URL = `/organizations/${ORG_ID}/reports/tickets-daily`;
  const CSV_URL = `/organizations/${ORG_ID}/reports/tickets-daily/export`;
  /** Permisos reales del rol "Cliente" (ensureClienteRole): los de un usuario del portal. */
  const PERMISOS_PORTAL = ['read:projects', 'read:tasks', 'read:chat', 'write:chat'];
  const PERMISOS_GESTION = ['read:projects', 'manage:projects'];

  let app: INestApplication;
  let prisma: DeepMockProxy<PrismaService>;
  let permisos: string[];

  const authStub: CanActivate = {
    canActivate(context: ExecutionContext) {
      context.switchToHttp().getRequest().user = {
        id: 'user-1',
        email: 'user-1@test.local',
        name: 'user-1',
        permissions: permisos,
        organizationId: ORG_ID,
        organizationIds: [ORG_ID],
      };
      return true;
    },
  };

  beforeAll(async () => {
    prisma = mockDeep<PrismaService>();

    const modulo = await Test.createTestingModule({
      controllers: [ReportController],
      providers: [ReportService, MetricsAggregator, { provide: PrismaService, useValue: prisma }],
    })
      .overrideGuard(AuthGuard)
      .useValue(authStub)
      .compile();

    app = modulo.createNestApplication();
    // El mismo ValidationPipe que main.ts.
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    app.useGlobalInterceptors(new TransformInterceptor());
    app.useGlobalFilters(new GlobalExceptionFilter({ isProduction: false } as AppConfigService));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    prisma.ticket.findMany.mockReset();
    prisma.ticket.findMany.mockResolvedValue([] as never);
  });

  it.each([JSON_URL, CSV_URL])('R5.2 — solo read:projects (el usuario del portal) recibe 403 en %s', async (url) => {
    permisos = PERMISOS_PORTAL;

    await request(app.getHttpServer()).get(`${url}?${RANGO}`).expect(403);

    expect(prisma.ticket.findMany).not.toHaveBeenCalled();
  });

  it('R1.1 / R1.6 / R5.2 — con manage:projects, 200 y la matriz dentro de { success, data }', async () => {
    permisos = PERMISOS_GESTION;

    const res = await request(app.getHttpServer()).get(`${JSON_URL}?${RANGO}`).expect(200);

    expect(res.body).toMatchObject({
      success: true,
      data: { from: '2026-11-01', to: '2026-11-30', rows: [], grandTotal: 0 },
    });
    expect(res.body.data.days).toHaveLength(30);
  });

  it('R2.1 / R2.3 / R5.2 — con manage:projects, 200 y el CSV con Content-Type y Content-Disposition', async () => {
    permisos = PERMISOS_GESTION;

    const res = await request(app.getHttpServer()).get(`${CSV_URL}?${RANGO}`).expect(200);

    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="tickets-por-dia_2026-11-01_2026-11-30.csv"',
    );
  });

  it.each([JSON_URL, CSV_URL])('R1.2 / R5.2 — un parámetro desconocido da 400 en %s', async (url) => {
    permisos = PERMISOS_GESTION;

    const res = await request(app.getHttpServer()).get(`${url}?${RANGO}&clientId=c-1`).expect(400);

    expect(res.body.error.code).toBe('BAD_REQUEST');
    expect(prisma.ticket.findMany).not.toHaveBeenCalled();
  });

  it.each([JSON_URL, CSV_URL])('R1.2 / R5.1.4 — una fecha sin formato YYYY-MM-DD da 400 en %s', async (url) => {
    permisos = PERMISOS_GESTION;

    const res = await request(app.getHttpServer()).get(`${url}?from=2026-11-1&to=2026-11-30`).expect(400);

    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  it('R2.1 — el export valida igual que el JSON: from posterior a to da 400 INVALID_DATE_RANGE', async () => {
    permisos = PERMISOS_GESTION;

    const res = await request(app.getHttpServer())
      .get(`${CSV_URL}?from=2026-11-30&to=2026-11-01`)
      .expect(400);

    expect(res.body.error.code).toBe('INVALID_DATE_RANGE');
  });
});
