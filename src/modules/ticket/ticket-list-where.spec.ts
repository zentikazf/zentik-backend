import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { DeepMockProxy, mockDeep } from 'jest-mock-extended';
import { PrismaService } from '../../database/prisma.service';
import { AppConfigService } from '../../config/app.config';
import { OutboxService } from '../sync/outbox.service';
import { SlaResolverService } from '../sla/sla-resolver.service';
import { TicketService } from './ticket.service';
import { TicketEventsService } from './ticket-events.service';
import { TaskHoursGuardService } from './task-hours-guard.service';
import { plainToInstance } from 'class-transformer';
import { ListTicketsQueryDto, SlaOutcome } from './dto/list-tickets-query.dto';

/**
 * Tests del armado del `where` del listado de tickets.
 *
 * Nacen de dos hallazgos del barrido post-#42, ambos **400 duros** sobre el listado
 * principal — y pegajosos, porque los filtros se persisten en cookie 30 días:
 *
 *  - el panel "Más filtros" mandaba `projectId` y el DTO no lo declaraba; con
 *    `forbidNonWhitelisted: true` (main.ts) eso no se ignora, revienta;
 *  - el panel deja marcar VARIOS desenlaces SLA y los manda CSV, pero `slaOutcome`
 *    estaba tipado como valor único.
 *
 * Y de paso cubren la colisión que salió al arreglar el segundo: `COMPLIED` escribía
 * en `where.OR`, el MISMO array del buscador, anulándolo.
 *
 * Prisma MOCKEADO. Nunca toca una DB real.
 */
describe('TicketService — where del listado', () => {
  let service: TicketService;
  let prisma: DeepMockProxy<PrismaService>;

  const ORG = 'org-1';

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
    );
  });

  function buildWhere(query: Partial<ListTicketsQueryDto>): Prisma.TicketWhereInput {
    return service['buildOrgTicketsWhere'](ORG, query as ListTicketsQueryDto);
  }

  describe('projectId', () => {
    it('filtra por proyecto (antes el parámetro ni existía en el DTO → 400)', () => {
      expect(buildWhere({ projectId: 'project-9' })).toMatchObject({
        organizationId: ORG,
        projectId: 'project-9',
      });
    });

    it('sin projectId no agrega la condición (no restringe de más)', () => {
      expect(buildWhere({})).not.toHaveProperty('projectId');
    });
  });

  describe('slaOutcome', () => {
    it('un solo desenlace: la cláusula va sola, sin OR innecesario', () => {
      const where = buildWhere({ slaOutcome: [SlaOutcome.NO_SLA] });

      expect(where.AND).toEqual([{ responseDeadline: null, resolutionDeadline: null }]);
    });

    it('varios desenlaces: se combinan con OR (antes: 400)', () => {
      const where = buildWhere({
        slaOutcome: [SlaOutcome.NO_SLA, SlaOutcome.BREACHED_BOTH],
      });

      expect(where.AND).toEqual([
        {
          OR: [
            { responseDeadline: null, resolutionDeadline: null },
            { slaResponseBreached: true, slaResolutionBreached: true },
          ],
        },
      ]);
    });

    /**
     * El bug que apareció al arreglar el anterior: `COMPLIED` empujaba sus dos
     * cláusulas dentro de `where.OR`, que es el array que usa el buscador. El OR
     * resultante era "título coincide O id coincide O ticketNumber coincide O tiene
     * responseDeadline O tiene resolutionDeadline" → el texto buscado dejaba de
     * filtrar y aparecían tickets que no lo contenían.
     */
    it('COMPLIED + búsqueda: el OR del buscador queda INTACTO (no se mezclan)', () => {
      const where = buildWhere({ slaOutcome: [SlaOutcome.COMPLIED], search: 'factura' });

      // El OR de nivel superior sigue siendo SOLO el del buscador.
      expect(where.OR).toHaveLength(3);
      expect(where.OR).toEqual(
        expect.arrayContaining([
          { title: { contains: 'factura', mode: 'insensitive' } },
        ]),
      );
      // Y la condición de "tiene alguna deadline" quedó aislada dentro del AND.
      expect(where.AND).toEqual([
        {
          slaResponseBreached: false,
          slaResolutionBreached: false,
          status: 'RESOLVED',
          OR: [{ responseDeadline: { not: null } }, { resolutionDeadline: { not: null } }],
        },
      ]);
    });

    it('array vacío no filtra nada', () => {
      expect(buildWhere({ slaOutcome: [] })).not.toHaveProperty('AND');
    });
  });
});

/**
 * El `@Transform(toArray)` de los facets multi-select.
 *
 * El frontend los manda CSV (`?criticality=HIGH,LOW`). La versión original de
 * `toArray` solo envolvía el string entero (`["HIGH,LOW"]`), que
 * `@IsEnum(..., { each: true })` rechaza → **400 en el listado** apenas se marcaba
 * una segunda casilla. Con un solo valor funcionaba, y por eso pasó desapercibido
 * en los tres facets a la vez (criticidad, categoría y desenlace SLA).
 */
describe('ListTicketsQueryDto — facets CSV', () => {
  function transformOf(field: keyof ListTicketsQueryDto): (v: unknown) => unknown {
    return (raw: unknown) =>
      (plainToInstance(ListTicketsQueryDto, { [field]: raw }) as Record<string, unknown>)[field];
  }

  it.each(['criticality', 'category', 'slaOutcome'] as const)(
    '%s: un CSV se parte en varios valores (antes: 400)',
    (field) => {
      expect(transformOf(field)('HIGH,LOW')).toEqual(['HIGH', 'LOW']);
    },
  );

  it('un solo valor sigue llegando como array de uno', () => {
    expect(transformOf('criticality')('HIGH')).toEqual(['HIGH']);
  });

  it('tolera espacios alrededor de las comas', () => {
    expect(transformOf('criticality')('HIGH , LOW')).toEqual(['HIGH', 'LOW']);
  });

  it('string vacío no produce un valor fantasma que rompa el IsEnum', () => {
    expect(transformOf('criticality')('')).toEqual([]);
  });

  it('ausente sigue siendo undefined (no filtra)', () => {
    expect(transformOf('criticality')(undefined)).toBeUndefined();
  });
});

/**
 * #80 A (R6) — `status` con uno o varios valores y el filtro `assignment`.
 *
 * Los parámetros pasan por un `ValidationPipe` con la MISMA configuración que main.ts: así se prueba el
 * camino de un request de verdad (CSV partido, 400 por valor inválido) y el `where` que arma el service.
 * Prisma MOCKEADO. Nunca toca una DB real.
 */
describe('#80 A — la lista filtra por varios estados y por asignación (R6)', () => {
  let service: TicketService;
  let prisma: DeepMockProxy<PrismaService>;

  const ORG = 'org-1';
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  });

  /** Sin tarea, o con tarea y sin asignados (design § Firmas). */
  const UNASSIGNED_CLAUSE = {
    OR: [{ taskId: null }, { task: { is: { assignments: { none: {} } } } }],
  };
  /** Con tarea y al menos un asignado. */
  const ASSIGNED_CLAUSE = { task: { is: { assignments: { some: {} } } } };
  const SEARCH_OR = [
    { title: { contains: 'factura', mode: 'insensitive' } },
    { id: { contains: 'factura', mode: 'insensitive' } },
    { ticketNumber: { contains: 'factura', mode: 'insensitive' } },
  ];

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
    );
  });

  function parse(raw: Record<string, string>): Promise<ListTicketsQueryDto> {
    return pipe.transform(raw, { type: 'query', metatype: ListTicketsQueryDto }) as Promise<ListTicketsQueryDto>;
  }

  async function whereOf(raw: Record<string, string>): Promise<Prisma.TicketWhereInput> {
    return service['buildOrgTicketsWhere'](ORG, await parse(raw));
  }

  /** Los mensajes del 400, o falla si el pipe no rechaza. */
  async function rejection(raw: Record<string, string>): Promise<unknown> {
    const err = await parse(raw).then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(BadRequestException);
    return ((err as BadRequestException).getResponse() as { message: unknown }).message;
  }

  describe('status (R6.1)', () => {
    it('OPEN,IN_PROGRESS: filtra por los dos estados', async () => {
      expect((await whereOf({ status: 'OPEN,IN_PROGRESS' })).status).toEqual({
        in: ['OPEN', 'IN_PROGRESS'],
      });
    });

    it('un solo estado arma el mismo where que hoy (igualdad, no `in`)', async () => {
      expect(await whereOf({ status: 'OPEN' })).toEqual({ organizationId: ORG, status: 'OPEN' });
    });

    it('sin status no filtra por estado', async () => {
      expect(await whereOf({})).not.toHaveProperty('status');
    });
  });

  describe('assignment (R6.2)', () => {
    it('UNASSIGNED: sin tarea, o con tarea sin asignados', async () => {
      expect((await whereOf({ assignment: 'UNASSIGNED' })).AND).toEqual([UNASSIGNED_CLAUSE]);
    });

    it('ASSIGNED: con tarea y al menos un asignado', async () => {
      expect((await whereOf({ assignment: 'ASSIGNED' })).AND).toEqual([ASSIGNED_CLAUSE]);
    });
  });

  describe('combinados, ninguno anula al otro (R6.4)', () => {
    it('assignment + búsqueda: el OR del buscador sigue intacto y la asignación va en el AND', async () => {
      const where = await whereOf({ assignment: 'UNASSIGNED', search: 'factura' });

      expect(where.OR).toEqual(SEARCH_OR);
      expect(where.AND).toEqual([UNASSIGNED_CLAUSE]);
    });

    it('assignment + assigneeId: aplican los dos', async () => {
      const where = await whereOf({ assignment: 'ASSIGNED', assigneeId: 'user-9' });

      expect(where.task).toEqual({ assignments: { some: { userId: 'user-9' } } });
      expect(where.AND).toEqual([ASSIGNED_CLAUSE]);
    });

    it('assignment + slaOutcome: los dos quedan en el AND', async () => {
      const where = await whereOf({ assignment: 'UNASSIGNED', slaOutcome: 'NO_SLA' });

      expect(where.AND).toEqual([
        { responseDeadline: null, resolutionDeadline: null },
        UNASSIGNED_CLAUSE,
      ]);
    });

    it('varios estados + búsqueda + asignación', async () => {
      const where = await whereOf({
        status: 'OPEN,IN_PROGRESS',
        search: 'factura',
        assignment: 'ASSIGNED',
      });

      expect(where).toEqual({
        organizationId: ORG,
        status: { in: ['OPEN', 'IN_PROGRESS'] },
        OR: SEARCH_OR,
        AND: [ASSIGNED_CLAUSE],
      });
    });
  });

  describe('un valor inválido es 400 con un mensaje claro (R6.5)', () => {
    it('assignment=OTRO', async () => {
      expect(await rejection({ assignment: 'OTRO' })).toEqual([
        'assignment debe ser UNASSIGNED o ASSIGNED',
      ]);
    });

    it('status con un valor que no existe', async () => {
      expect(await rejection({ status: 'OPEN,CERRADO' })).toEqual(['El estado no es valido']);
    });

    it('status vacío sigue siendo 400, como hoy', async () => {
      expect(await rejection({ status: '' })).toEqual(['El estado no es valido']);
    });
  });

  it('el CSV usa los mismos filtros que la lista (R6.3)', async () => {
    prisma.ticket.findMany.mockResolvedValue([] as never);
    prisma.ticket.count.mockResolvedValue(0 as never);
    const query = await parse({
      status: 'OPEN,IN_PROGRESS',
      assignment: 'UNASSIGNED',
      search: 'factura',
    });

    await service.getOrgTickets(ORG, query);
    await service.exportTicketsCsv(ORG, query);

    const [listCall, csvCall] = prisma.ticket.findMany.mock.calls;
    expect(listCall[0]!.where).toEqual({
      organizationId: ORG,
      status: { in: ['OPEN', 'IN_PROGRESS'] },
      OR: SEARCH_OR,
      AND: [UNASSIGNED_CLAUSE],
    });
    expect(csvCall[0]!.where).toEqual(listCall[0]!.where);
  });

  /**
   * Sin `assignment` y con un solo `status`, la lista y el CSV tienen que pedirle a la base lo mismo que
   * antes de #80. El literal es el `where` que armaba el código anterior para esta misma consulta.
   */
  describe('sin los parámetros nuevos, la lista y el CSV piden lo mismo que antes', () => {
    const RAW = {
      status: 'RESOLVED',
      clientId: 'client-1',
      assigneeId: 'user-1',
      search: 'factura',
      criticality: 'HIGH,LOW',
      slaOutcome: 'NO_SLA',
      overshootBucket: 'LT_1H',
    };
    const BEFORE = {
      organizationId: ORG,
      status: 'RESOLVED',
      clientId: 'client-1',
      task: { assignments: { some: { userId: 'user-1' } } },
      OR: SEARCH_OR,
      criticality: { in: ['HIGH', 'LOW'] },
      AND: [{ responseDeadline: null, resolutionDeadline: null }],
      overshootMinutes: { gte: 0, lt: 60 },
    };

    it('lista', async () => {
      prisma.ticket.findMany.mockResolvedValue([] as never);
      prisma.ticket.count.mockResolvedValue(0 as never);

      await service.getOrgTickets(ORG, await parse(RAW));

      expect(prisma.ticket.findMany.mock.calls[0][0]!.where).toEqual(BEFORE);
      expect(prisma.ticket.count.mock.calls[0][0]!.where).toEqual(BEFORE);
    });

    it('CSV', async () => {
      prisma.ticket.findMany.mockResolvedValue([] as never);

      await service.exportTicketsCsv(ORG, await parse(RAW));

      expect(prisma.ticket.findMany.mock.calls[0][0]!.where).toEqual(BEFORE);
    });
  });
});
