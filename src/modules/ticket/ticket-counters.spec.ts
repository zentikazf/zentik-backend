import { ValidationPipe } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { DeepMockProxy, mockDeep } from 'jest-mock-extended';
import { PrismaService } from '../../database/prisma.service';
import { AppConfigService } from '../../config/app.config';
import { OutboxService } from '../sync/outbox.service';
import { SlaResolverService } from '../sla/sla-resolver.service';
import { TaskHoursGuardService } from '../task/task-hours-guard.service';
import { TicketEventsService } from './ticket-events.service';
import { TicketService } from './ticket.service';
import { ListTicketsQueryDto } from './dto/list-tickets-query.dto';

/**
 * #80 B (R4, R5) — `getTicketCounters`: los contadores de tickets abiertos de la bandeja.
 *
 * Los parámetros pasan por un `ValidationPipe` con la misma configuración que main.ts, así el DTO es una
 * instancia de verdad (con los getters de overshoot), como en un request.
 *
 * Prisma MOCKEADO: estos tests fijan QUÉ se le pide a la base. Que los números de la base coincidan con
 * la lista se verifica contra la DB local (caso 7 de R9.1, en `progress/impl_<feature>.md`).
 */
describe('TicketService.getTicketCounters — contadores de tickets abiertos (#80 B)', () => {
  let service: TicketService;
  let prisma: DeepMockProxy<PrismaService>;

  const ORG = 'org-1';
  const OPEN_UNIVERSE = { in: ['OPEN', 'IN_PROGRESS'] };
  const UNASSIGNED_CLAUSE = {
    OR: [{ taskId: null }, { task: { is: { assignments: { none: {} } } } }],
  };
  const ASSIGNED_CLAUSE = { task: { is: { assignments: { some: {} } } } };
  const SEARCH_OR = [
    { title: { contains: 'factura', mode: 'insensitive' } },
    { id: { contains: 'factura', mode: 'insensitive' } },
    { ticketNumber: { contains: 'factura', mode: 'insensitive' } },
  ];

  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  });

  function parse(raw: Record<string, string>): Promise<ListTicketsQueryDto> {
    return pipe.transform(raw, { type: 'query', metatype: ListTicketsQueryDto }) as Promise<ListTicketsQueryDto>;
  }

  async function counters(raw: Record<string, string> = {}) {
    return service.getTicketCounters(ORG, await parse(raw));
  }

  /**
   * Los `where` que usó cada contador. `Promise.all` arma las consultas en este orden: el total, los sin
   * asignar, el `groupBy` por cliente y el de asignaciones por asesor.
   */
  function wheres() {
    const [total, unassigned] = prisma.ticket.count.mock.calls.map(
      ([args]) => args!.where as Prisma.TicketWhereInput,
    );
    const byClient = prisma.ticket.groupBy.mock.calls[0][0].where as Prisma.TicketWhereInput;
    const byAssignee = prisma.taskAssignment.groupBy.mock.calls[0][0]
      .where as Prisma.TaskAssignmentWhereInput;
    return { total, unassigned, byClient, byAssignee };
  }

  /** Cuántas consultas hizo el service, sumando todos los métodos de Prisma que usa. */
  function queryCount(): number {
    return (
      prisma.ticket.count.mock.calls.length +
      prisma.ticket.groupBy.mock.calls.length +
      prisma.taskAssignment.groupBy.mock.calls.length +
      prisma.client.findMany.mock.calls.length +
      prisma.user.findMany.mock.calls.length +
      prisma.ticket.findMany.mock.calls.length +
      prisma.ticket.findFirst.mock.calls.length +
      prisma.ticket.findUnique.mock.calls.length
    );
  }

  /** Simula la base: `count` según el `where`, y los dos `groupBy` con sus filas. */
  function givenDb(opts: {
    total?: number;
    unassigned?: number;
    byClient?: Array<{ clientId: string; count: number }>;
    byAssignee?: Array<{ userId: string; count: number }>;
    clients?: Array<{ id: string; name: string }>;
    users?: Array<{ id: string; name: string; image: string | null }>;
  }) {
    prisma.ticket.count.mockImplementation(((args: { where: Prisma.TicketWhereInput }) => {
      const isUnassigned = JSON.stringify(args.where.AND ?? []).includes('"none"');
      return Promise.resolve(isUnassigned ? (opts.unassigned ?? 0) : (opts.total ?? 0));
    }) as never);
    prisma.ticket.groupBy.mockResolvedValue(
      (opts.byClient ?? []).map((r) => ({ clientId: r.clientId, _count: { _all: r.count } })) as never,
    );
    prisma.taskAssignment.groupBy.mockResolvedValue(
      (opts.byAssignee ?? []).map((r) => ({ userId: r.userId, _count: { _all: r.count } })) as never,
    );
    prisma.client.findMany.mockResolvedValue((opts.clients ?? []) as never);
    prisma.user.findMany.mockResolvedValue((opts.users ?? []) as never);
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
    );
    givenDb({});
  });

  // ── Caso 1 de R9.1: los números ───────────────────────────────────────────
  describe('los cinco contadores (R4.2, R4.3, R5.2)', () => {
    it('total, sin asignar y asignados = total menos sin asignar', async () => {
      givenDb({ total: 10, unassigned: 4 });

      const res = await counters();

      expect(res).toMatchObject({ total: 10, unassigned: 4, assigned: 6 });
    });

    it('sin asignar cuenta los tickets sin tarea y los que tienen tarea sin asignados', async () => {
      await counters();

      expect(wheres().unassigned).toEqual({
        organizationId: ORG,
        status: OPEN_UNIVERSE,
        AND: [UNASSIGNED_CLAUSE],
      });
    });

    it('por cliente: cada cliente con su nombre y su cantidad', async () => {
      givenDb({
        byClient: [{ clientId: 'client-a', count: 3 }],
        clients: [{ id: 'client-a', name: 'Acme' }],
      });

      const res = await counters();

      expect(res.byClient).toEqual([{ clientId: 'client-a', name: 'Acme', count: 3 }]);
      expect(prisma.ticket.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({ by: ['clientId'], _count: { _all: true } }),
      );
    });

    it('por asesor: un ticket con dos asignados suma uno a cada uno (la suma puede pasar a "Asignados")', async () => {
      // Un solo ticket abierto, asignado a dos asesores: se cuentan asignaciones, no tickets.
      givenDb({
        total: 1,
        unassigned: 0,
        byAssignee: [
          { userId: 'user-1', count: 1 },
          { userId: 'user-2', count: 1 },
        ],
        users: [
          { id: 'user-1', name: 'Ana', image: 'https://img/ana.png' },
          { id: 'user-2', name: 'Beto', image: null },
        ],
      });

      const res = await counters();

      expect(res.assigned).toBe(1);
      expect(res.byAssignee).toEqual([
        { userId: 'user-1', name: 'Ana', image: 'https://img/ana.png', count: 1 },
        { userId: 'user-2', name: 'Beto', image: null, count: 1 },
      ]);
      expect(prisma.taskAssignment.groupBy).toHaveBeenCalledWith({
        by: ['userId'],
        where: { task: { is: { ticket: { is: wheres().total } } } },
        _count: { _all: true },
      });
    });

    it('las listas van por cantidad, de mayor a menor, y después por nombre (R4.5)', async () => {
      givenDb({
        byClient: [
          { clientId: 'c-zeta', count: 2 },
          { clientId: 'c-beta', count: 5 },
          { clientId: 'c-alfa', count: 2 },
        ],
        clients: [
          { id: 'c-zeta', name: 'Zeta' },
          { id: 'c-beta', name: 'Beta' },
          { id: 'c-alfa', name: 'Álamo' },
        ],
        byAssignee: [
          { userId: 'u-1', count: 1 },
          { userId: 'u-2', count: 4 },
          { userId: 'u-3', count: 1 },
        ],
        users: [
          { id: 'u-1', name: 'Pedro', image: null },
          { id: 'u-2', name: 'Lucía', image: null },
          { id: 'u-3', name: 'Ana', image: null },
        ],
      });

      const res = await counters();

      expect(res.byClient.map((c) => c.name)).toEqual(['Beta', 'Álamo', 'Zeta']);
      expect(res.byAssignee.map((a) => a.name)).toEqual(['Lucía', 'Ana', 'Pedro']);
    });

    it('solo cuenta tickets de la org pedida, y el nombre del cliente también se busca en esa org (R5.3)', async () => {
      givenDb({ byClient: [{ clientId: 'client-a', count: 1 }] });

      await counters();

      const w = wheres();
      expect(w.total.organizationId).toBe(ORG);
      expect(w.unassigned.organizationId).toBe(ORG);
      expect(w.byClient.organizationId).toBe(ORG);
      expect(prisma.client.findMany).toHaveBeenCalledWith({
        where: { organizationId: ORG, id: { in: ['client-a'] } },
        select: { id: true, name: true },
      });
    });

    it('el universo son los abiertos: Resuelto, Cancelado y En revisión quedan afuera aunque pidan otro estado (R4.1, R5.6)', async () => {
      await counters({ status: 'RESOLVED' });

      const w = wheres();
      expect(w.total.status).toEqual(OPEN_UNIVERSE);
      expect(w.unassigned.status).toEqual(OPEN_UNIVERSE);
      expect(w.byClient.status).toEqual(OPEN_UNIVERSE);
    });

    it('ignora status, page, limit, sortBy y sortOrder: piden lo mismo con o sin ellos (R5.1)', async () => {
      await counters({ search: 'factura' });
      const sinEllos = JSON.stringify(wheres());
      prisma.ticket.count.mockClear();
      prisma.ticket.groupBy.mockClear();
      prisma.taskAssignment.groupBy.mockClear();

      await counters({
        search: 'factura',
        status: 'CLOSED',
        page: '3',
        limit: '10',
        sortBy: 'resolvedAt',
        sortOrder: 'asc',
      });

      expect(JSON.stringify(wheres())).toBe(sinEllos);
      const [countArgs] = prisma.ticket.count.mock.calls[0];
      expect(countArgs).not.toHaveProperty('skip');
      expect(countArgs).not.toHaveProperty('take');
    });
  });

  // ── Caso 2 de R9.1: los filtros ───────────────────────────────────────────
  describe('filtros (R4.4)', () => {
    it('la búsqueda y los demás filtros aplican a todos los contadores', async () => {
      await counters({ search: 'factura', criticality: 'HIGH,CRITICAL' });

      const w = wheres();
      for (const where of [w.total, w.unassigned, w.byClient]) {
        expect(where.OR).toEqual(SEARCH_OR);
        expect(where.criticality).toEqual({ in: ['HIGH', 'CRITICAL'] });
      }
      expect(w.byAssignee).toEqual({ task: { is: { ticket: { is: w.total } } } });
    });

    it('"Por cliente" ignora el cliente elegido; los demás lo respetan', async () => {
      await counters({ clientId: 'client-a' });

      const w = wheres();
      expect(w.byClient).not.toHaveProperty('clientId');
      expect(w.total.clientId).toBe('client-a');
      expect(w.unassigned.clientId).toBe('client-a');
    });

    it('"Abiertos", "Sin asignar", "Asignados" y "Por asesor" ignoran la asignación y el asesor elegidos; "Por cliente" los respeta', async () => {
      await counters({ assignment: 'ASSIGNED', assigneeId: 'user-1' });

      const w = wheres();
      expect(w.total).toEqual({ organizationId: ORG, status: OPEN_UNIVERSE });
      expect(w.unassigned).toEqual({
        organizationId: ORG,
        status: OPEN_UNIVERSE,
        AND: [UNASSIGNED_CLAUSE],
      });
      expect(w.byClient).toEqual({
        organizationId: ORG,
        status: OPEN_UNIVERSE,
        task: { assignments: { some: { userId: 'user-1' } } },
        AND: [ASSIGNED_CLAUSE],
      });
    });

    it('con overshootBucket, el filtro de overshoot sigue en todos (la trampa del spread, D10)', async () => {
      await counters({ overshootBucket: 'BETWEEN_1_4H' });

      const w = wheres();
      for (const where of [w.total, w.unassigned, w.byClient]) {
        expect(where.overshootMinutes).toEqual({ gte: 60, lt: 240 });
      }
    });
  });

  // ── Caso 3 de R9.1: cantidad fija de consultas ────────────────────────────
  it('hace la misma cantidad de consultas con 1 cliente y 1 asesor que con 50 (R5.7)', async () => {
    const many = (n: number, prefix: string) =>
      Array.from({ length: n }, (_, i) => ({ id: `${prefix}-${i}`, count: 1 }));

    givenDb({
      byClient: many(1, 'c').map((r) => ({ clientId: r.id, count: r.count })),
      byAssignee: many(1, 'u').map((r) => ({ userId: r.id, count: r.count })),
    });
    await counters();
    const withOne = queryCount();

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
    givenDb({
      byClient: many(50, 'c').map((r) => ({ clientId: r.id, count: r.count })),
      byAssignee: many(50, 'u').map((r) => ({ userId: r.id, count: r.count })),
    });
    await counters();

    expect(queryCount()).toBe(withOne);
    expect(withOne).toBe(6);
  });

  // ── Caso 6 de R9.1: el número del contador es el total de la lista ────────
  /**
   * R4.7: después del clic, el total de la lista es el número del contador. Para eso, cada contador
   * cuenta con el mismo `where` que arma la lista con el filtro del clic (R4.6). Acá se compara el
   * `where` del contador con el que usa `getOrgTickets` para contar, con la misma búsqueda y filtros.
   */
  describe('invariante R4.7: cada contador usa el where de la lista con el filtro de su clic', () => {
    const BASE = { search: 'factura', criticality: 'HIGH', clientId: 'client-a' };

    async function listCountWhere(raw: Record<string, string>): Promise<Prisma.TicketWhereInput> {
      prisma.ticket.findMany.mockResolvedValue([] as never);
      prisma.ticket.count.mockClear();
      await service.getOrgTickets(ORG, await parse({ ...raw, status: 'OPEN,IN_PROGRESS' }));
      return prisma.ticket.count.mock.calls[0][0]!.where as Prisma.TicketWhereInput;
    }

    it('Abiertos: la lista sin asignación ni asesor', async () => {
      await counters({ ...BASE, assignment: 'UNASSIGNED', assigneeId: 'user-1' });
      const { total } = wheres();

      expect(await listCountWhere(BASE)).toEqual(total);
    });

    it('Sin asignar: la lista con assignment=UNASSIGNED', async () => {
      await counters({ ...BASE, assigneeId: 'user-1' });
      const { unassigned } = wheres();

      expect(await listCountWhere({ ...BASE, assignment: 'UNASSIGNED' })).toEqual(unassigned);
    });

    it('Asignados: la lista con assignment=ASSIGNED es el complemento de "Sin asignar" dentro de "Abiertos"', async () => {
      await counters(BASE);
      const { total, unassigned } = wheres();

      const assignedList = await listCountWhere({ ...BASE, assignment: 'ASSIGNED' });

      // Los dos difieren de "Abiertos" solo en la cláusula de asignación, y esas dos se complementan.
      expect(assignedList).toEqual({ ...total, AND: [ASSIGNED_CLAUSE] });
      expect(unassigned).toEqual({ ...total, AND: [UNASSIGNED_CLAUSE] });
    });

    it('un cliente: la lista con ese cliente cuenta lo mismo que su fila de "Por cliente"', async () => {
      await counters({ ...BASE, assignment: 'ASSIGNED' });
      const { byClient } = wheres();

      expect(await listCountWhere({ ...BASE, assignment: 'ASSIGNED', clientId: 'client-b' })).toEqual({
        ...byClient,
        clientId: 'client-b',
      });
    });

    it('un asesor: la lista con ese asesor cuenta lo mismo que su fila de "Por asesor"', async () => {
      await counters({ ...BASE, assignment: 'UNASSIGNED' });
      const { total, byAssignee } = wheres();

      // "Por asesor" cuenta asignaciones de ese usuario en los tickets de "Abiertos"; la tarea tiene una
      // sola asignación por usuario (@@unique), así que es la cantidad de tickets con ese asesor.
      expect(byAssignee).toEqual({ task: { is: { ticket: { is: total } } } });
      expect(await listCountWhere({ ...BASE, assigneeId: 'user-7' })).toEqual({
        ...total,
        task: { assignments: { some: { userId: 'user-7' } } },
      });
    });
  });
});
