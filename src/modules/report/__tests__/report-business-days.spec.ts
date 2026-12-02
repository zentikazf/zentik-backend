import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { MetricsAggregator, ReportService } from '../report.service';

/**
 * #77 R3.1 / R3.2 / R9.1.3 / R9.1.5 — los reportes cortan los días y el mes en hora de Paraguay.
 *
 * Prisma mockeado: NUNCA toca una base. Jest corre con TZ=UTC, como Railway: lo que dependa de la hora del
 * servidor falla acá. Fechas de julio, con bordes de 21:00–24:00 y 00:00–03:00 de Paraguay.
 */
describe('ReportService — días de Paraguay (#77 R3.1, R3.2)', () => {
  const ORG_ID = 'org-1';
  const PROJECT_ID = 'project-1';
  /** Julio de Paraguay como instantes: de sus 00:00 (03:00Z) al último milisegundo del 31. */
  const JULY = { gte: new Date('2026-07-01T03:00:00.000Z'), lte: new Date('2026-08-01T02:59:59.999Z') };

  let prisma: DeepMockProxy<PrismaService>;
  let service: ReportService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    service = new ReportService(prisma, new MetricsAggregator(prisma));
    prisma.$queryRaw.mockResolvedValue([] as never);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  /** Valores interpolados en el `$queryRaw` número `call` (el SQL es un tagged template). */
  function rawValues(call: number): unknown[] {
    return prisma.$queryRaw.mock.calls[call].slice(1);
  }

  describe('rango de fechas (buildDateRange)', () => {
    it('R3.1 — del 01/07 al 31/07 cubre los días de Paraguay enteros: el último día ya no queda afuera', async () => {
      const result = await service.getOverview(ORG_ID, '2026-07-01', '2026-07-31');

      expect(result.period).toEqual({ startDate: JULY.gte, endDate: JULY.lte });
      expect(prisma.auditLog.findMany.mock.calls[0][0]?.where?.createdAt).toEqual(JULY);
      expect(rawValues(0)).toEqual(expect.arrayContaining([JULY.gte, JULY.lte]));
    });

    it('R1.2 — un ISO completo se toma tal cual, como antes', async () => {
      const result = await service.getOverview(ORG_ID, '2026-07-01T00:00:00.000Z', '2026-07-31T23:59:59.999Z');

      expect(result.period).toEqual({
        startDate: new Date('2026-07-01T00:00:00.000Z'),
        endDate: new Date('2026-07-31T23:59:59.999Z'),
      });
    });

    it('R3.1 — sin fechas va del 1° del mes de Paraguay hasta ahora: el 31/07 a las 22:30 todavía es julio', async () => {
      const now = new Date('2026-08-01T01:30:00Z');
      jest.useFakeTimers().setSystemTime(now);

      const result = await service.getOverview(ORG_ID);

      expect(result.period).toEqual({ startDate: JULY.gte, endDate: now });
    });

    it('R3.1 — el resumen personal cuenta las tareas cerradas en el día de Paraguay entero', async () => {
      prisma.task.count.mockResolvedValue(0 as never);
      prisma.timeEntry.aggregate.mockResolvedValue({ _sum: { duration: 0 } } as never);
      prisma.task.findMany.mockResolvedValue([] as never);

      await service.getPersonalSummary('user-1', '2026-07-15', '2026-07-15');

      expect(prisma.task.count.mock.calls[0][0]?.where?.updatedAt).toEqual({
        gte: new Date('2026-07-15T03:00:00.000Z'),
        lte: new Date('2026-07-16T02:59:59.999Z'),
      });
    });

    it('R3.4 — "próximos" va de hoy de Paraguay a siete días después, por fecha: a las 22:00 la que vence hoy sigue adentro', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-07-16T01:00:00Z')); // 15/07 22:00 en Paraguay
      prisma.task.count.mockResolvedValue(0 as never);
      prisma.timeEntry.aggregate.mockResolvedValue({ _sum: { duration: 0 } } as never);
      prisma.task.findMany.mockResolvedValue([] as never);

      await service.getPersonalSummary('user-1');

      // dueDate es la medianoche UTC del día elegido (R0.3). El plazo sigue siendo de siete días, como antes.
      expect(prisma.task.findMany.mock.calls[0][0]?.where?.dueDate).toEqual({
        gte: new Date('2026-07-15T00:00:00.000Z'),
        lte: new Date('2026-07-22T00:00:00.000Z'),
      });
    });
  });

  describe('team-monthly', () => {
    beforeEach(() => {
      prisma.organizationMember.findMany.mockResolvedValue([
        { user: { id: 'user-1', name: 'Ana', image: null }, role: { name: 'Developer' } },
      ] as never);
      prisma.taskAssignment.findMany.mockResolvedValue([] as never);
      prisma.timeEntry.groupBy.mockResolvedValue([] as never);
    });

    it('R3.1 — el mes YYYY-MM es el mes de Paraguay: las tareas cerradas el 31 a la noche entran', async () => {
      const result = await service.getTeamMonthly(ORG_ID, '2026-07');

      expect(result.month).toBe('2026-07');
      expect(prisma.taskAssignment.findMany.mock.calls[0][0]?.where?.task).toMatchObject({ endDate: JULY });
    });

    it('R3.1 — sin mes usa el de Paraguay: el 31/07 a las 22:30 todavía es julio', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-08-01T01:30:00Z'));

      const result = await service.getTeamMonthly(ORG_ID);

      expect(result.month).toBe('2026-07');
      expect(prisma.taskAssignment.findMany.mock.calls[0][0]?.where?.task).toMatchObject({ endDate: JULY });
    });
  });

  describe('burndown del proyecto (R3.2)', () => {
    /** Tarea con el `select` del burndown. Las fechas, en Z; sin `endDate`, null. */
    function task(status: string, createdAt: string, updatedAt: string, endDate?: string) {
      return {
        status,
        createdAt: new Date(createdAt),
        updatedAt: new Date(updatedAt),
        endDate: endDate ? new Date(endDate) : null,
      };
    }

    it('R3.2 / R9.1.5 — un cierre a las 22:00 de Paraguay cuenta en su día, con los demás cierres de ese día', async () => {
      prisma.task.findMany.mockResolvedValue([
        task('DONE', '2026-07-10T15:00:00Z', '2026-07-15T13:00:00Z'), // cerrada el 15 a las 10:00
        task('DONE', '2026-07-10T15:00:00Z', '2026-07-16T01:00:00Z'), // cerrada el 15 a las 22:00
        task('TODO', '2026-07-16T01:30:00Z', '2026-07-16T01:30:00Z'), // creada el 15 a las 22:30
        task('IN_PROGRESS', '2026-07-10T15:00:00Z', '2026-07-12T15:00:00Z'),
        task('CANCELLED', '2026-07-10T15:00:00Z', '2026-07-12T15:00:00Z'),
      ] as never);

      const result = await service.getBurndown(PROJECT_ID, '2026-07-14', '2026-07-17');

      // Cada punto es la foto al empezar ese día de Paraguay, como antes con la medianoche UTC: todo lo del 15
      // (también lo de las 22:00) se ve desde el punto del 16. Con el corte UTC, lo de las 22:00 caía en el del 17.
      // R10.1: el 14 y el 15 las dos DONE todavía estaban abiertas, así que cuentan como pendientes.
      expect(result.chartData).toEqual([
        { date: new Date('2026-07-14T00:00:00.000Z'), remaining: 3, completed: 0 },
        { date: new Date('2026-07-15T00:00:00.000Z'), remaining: 3, completed: 0 },
        { date: new Date('2026-07-16T00:00:00.000Z'), remaining: 2, completed: 2 },
        { date: new Date('2026-07-17T00:00:00.000Z'), remaining: 2, completed: 2 },
      ]);
      expect(result.period).toEqual({
        startDate: new Date('2026-07-14T03:00:00.000Z'),
        endDate: new Date('2026-07-18T02:59:59.999Z'),
      });
      expect(prisma.task.findMany.mock.calls[0][0]?.where).toEqual({ projectId: PROJECT_ID });
    });

    it('R10.1 — una tarea cerrada después del día pedido cuenta como pendiente ese día', async () => {
      prisma.task.findMany.mockResolvedValue([
        // DONE el 16 a las 12:00 de Paraguay (endDate); CANCELLED el 15 a las 12:00 (updatedAt).
        task('DONE', '2026-07-10T15:00:00Z', '2026-07-16T15:00:00Z', '2026-07-16T15:00:00Z'),
        task('CANCELLED', '2026-07-10T15:00:00Z', '2026-07-15T15:00:00Z'),
      ] as never);

      const result = await service.getBurndown(PROJECT_ID, '2026-07-14', '2026-07-17');

      // Pendientes = creadas hasta el borde menos cerradas hasta el borde. La CANCELLED sale de las pendientes
      // desde el punto del 16 y nunca cuenta como completada; la DONE se completa en el punto del 17.
      expect(result.chartData).toEqual([
        { date: new Date('2026-07-14T00:00:00.000Z'), remaining: 2, completed: 0 },
        { date: new Date('2026-07-15T00:00:00.000Z'), remaining: 2, completed: 0 },
        { date: new Date('2026-07-16T00:00:00.000Z'), remaining: 1, completed: 0 },
        { date: new Date('2026-07-17T00:00:00.000Z'), remaining: 0, completed: 1 },
      ]);
    });

    it('R10.1 — una tarea DONE se cierra en su endDate, y sin endDate en su updatedAt', async () => {
      prisma.task.findMany.mockResolvedValue([
        // Cerrada el 12 y editada el 20: cuenta el cierre, no la edición.
        task('DONE', '2026-07-10T15:00:00Z', '2026-07-20T15:00:00Z', '2026-07-12T15:00:00Z'),
        // Sin endDate: se cierra en su updatedAt, el 13.
        task('DONE', '2026-07-10T15:00:00Z', '2026-07-13T15:00:00Z'),
      ] as never);

      const result = await service.getBurndown(PROJECT_ID, '2026-07-15', '2026-07-15');

      expect(result.chartData).toEqual([{ date: new Date('2026-07-15T00:00:00.000Z'), remaining: 0, completed: 2 }]);
    });

    it('R10.1 — un endDate elegido como fecha antes del alta no deja pendientes negativos ni completa antes de crearse', async () => {
      prisma.task.findMany.mockResolvedValue([
        // Creada el 15 a las 10:00 de Paraguay y cerrada con la fecha 15 (medianoche UTC: el 14 a las 21:00).
        task('DONE', '2026-07-15T13:00:00Z', '2026-07-15T20:00:00Z', '2026-07-15T00:00:00Z'),
      ] as never);

      const result = await service.getBurndown(PROJECT_ID, '2026-07-15', '2026-07-16');

      expect(result.chartData).toEqual([
        { date: new Date('2026-07-15T00:00:00.000Z'), remaining: 0, completed: 0 },
        { date: new Date('2026-07-16T00:00:00.000Z'), remaining: 0, completed: 1 },
      ]);
    });

    it('R10.1 — un rango de 367 días da 400 DATE_RANGE_TOO_LONG, sin consultar la base', async () => {
      const error = await service.getBurndown(PROJECT_ID, '2026-01-01', '2027-01-02').catch((e: unknown) => e);

      expect(error).toMatchObject({ code: 'DATE_RANGE_TOO_LONG', statusCode: 400 });
      expect(prisma.task.findMany).not.toHaveBeenCalled();
    });

    it('R10.1 — 366 días todavía entran: un punto por día', async () => {
      prisma.task.findMany.mockResolvedValue([] as never);

      const result = await service.getBurndown(PROJECT_ID, '2026-01-01', '2027-01-01');

      expect(result.chartData).toHaveLength(366);
      expect(result.chartData[365].date).toEqual(new Date('2027-01-01T00:00:00.000Z'));
    });

    it('R3.2 — sin fechas va del 1° del mes de Paraguay a hoy de Paraguay: el 02/07 a las 22:00 todavía no hay punto del 3', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-07-03T01:00:00Z'));
      prisma.task.findMany.mockResolvedValue([] as never);

      const result = await service.getBurndown(PROJECT_ID);

      expect(result.chartData.map((point) => point.date)).toEqual([
        new Date('2026-07-01T00:00:00.000Z'),
        new Date('2026-07-02T00:00:00.000Z'),
      ]);
    });
  });

  describe('horas por día de Paraguay (R3.3)', () => {
    /** Julio para las horas: por workedOn del 1 al 31, o sin workedOn por el día de Paraguay de su startTime. */
    const JULY_HOURS = {
      OR: [
        { workedOn: { gte: new Date('2026-07-01T00:00:00.000Z'), lte: new Date('2026-07-31T00:00:00.000Z') } },
        { workedOn: null, startTime: JULY },
      ],
    };
    const ISO = { from: '2026-07-01T00:00:00.000Z', to: '2026-07-31T23:59:59.999Z' };

    /** El `$queryRaw` número `call` como lo arma Prisma: el texto con `?` (espacios normalizados) y sus valores. */
    function rawQuery(call: number): { sql: string; values: unknown[] } {
      const [strings, ...values] = prisma.$queryRaw.mock.calls[call];
      const query = Prisma.sql(strings as readonly string[], ...values);
      return { sql: query.sql.replace(/\s+/g, ' '), values: query.values };
    }

    const DAY_HOURS_SQL =
      'te.worked_on BETWEEN ?::date AND ?::date OR (te.worked_on IS NULL AND te.start_time >= ? AND te.start_time <= ?)';

    it.each([
      ['productividad', (s: ReportService) => s.getProductivity(ORG_ID, '2026-07-01', '2026-07-31')],
      ['rentabilidad', (s: ReportService) => s.getProfitability(ORG_ID, '2026-07-01', '2026-07-31')],
      ['distribución de tiempo', (s: ReportService) => s.getTimeDistribution(PROJECT_ID, '2026-07-01', '2026-07-31')],
    ])(
      'R3.3 / R9.1.4 — %s: cada hora por su workedOn, o sin workedOn por el día de Paraguay de su start_time',
      async (_name, run) => {
        await run(service);

        const query = rawQuery(0);
        expect(query.sql).toContain(DAY_HOURS_SQL);
        expect(query.values).toEqual(expect.arrayContaining(['2026-07-01', '2026-07-31', JULY.gte, JULY.lte]));
      },
    );

    it('R10.4 (O2) — productividad: la condición de horas va entre paréntesis dentro del LEFT JOIN', async () => {
      await service.getProductivity(ORG_ID, '2026-07-01', '2026-07-31');

      // Sin el paréntesis, el OR se come `t.id = te.task_id AND te.user_id = u.id`: cada hora sin workedOn del
      // rango se cruzaría con todos los usuarios y tareas, y las horas saldrían infladas.
      expect(rawQuery(0).sql).toContain('AND te.user_id = u.id AND (te.worked_on BETWEEN');
    });

    it.each([
      ['productividad', (s: ReportService) => s.getProductivity(ORG_ID, ISO.from, ISO.to)],
      ['rentabilidad', (s: ReportService) => s.getProfitability(ORG_ID, ISO.from, ISO.to)],
      ['distribución de tiempo', (s: ReportService) => s.getTimeDistribution(PROJECT_ID, ISO.from, ISO.to)],
    ])('R1.2 — %s con un ISO completo, como antes: start_time con esos instantes', async (_name, run) => {
      await run(service);

      const query = rawQuery(0);
      expect(query.sql).toContain('te.start_time >= ? AND te.start_time <= ?');
      expect(query.sql).not.toContain('worked_on');
      expect(query.values).toEqual(expect.arrayContaining([new Date(ISO.from), new Date(ISO.to)]));
    });

    describe('resumen personal', () => {
      beforeEach(() => {
        prisma.task.count.mockResolvedValue(0 as never);
        prisma.timeEntry.aggregate.mockResolvedValue({ _sum: { duration: 0 } } as never);
        prisma.task.findMany.mockResolvedValue([] as never);
      });

      function hoursWhere() {
        return prisma.timeEntry.aggregate.mock.calls[0][0]?.where;
      }

      it('R3.3 — del 01/07 al 31/07 suma las cargas manuales, que antes quedaban afuera por endTime', async () => {
        await service.getPersonalSummary('user-1', '2026-07-01', '2026-07-31');

        expect(hoursWhere()).toEqual({ userId: 'user-1', ...JULY_HOURS });
      });

      it('R3.3 — sin fechas va del 1° del mes de Paraguay a hoy: el 31/07 a las 22:30 es julio entero', async () => {
        jest.useFakeTimers().setSystemTime(new Date('2026-08-01T01:30:00Z'));

        await service.getPersonalSummary('user-1');

        expect(hoursWhere()).toEqual({ userId: 'user-1', ...JULY_HOURS });
      });

      it('R1.2 — con un ISO completo, como antes: startTime desde y endTime hasta', async () => {
        await service.getPersonalSummary('user-1', ISO.from, ISO.to);

        expect(hoursWhere()).toEqual({
          userId: 'user-1',
          startTime: { gte: new Date(ISO.from) },
          endTime: { lte: new Date(ISO.to) },
        });
      });
    });

    it('R3.3 — team-monthly suma las horas confirmadas de julio por workedOn, o por el día de Paraguay de su startTime', async () => {
      prisma.organizationMember.findMany.mockResolvedValue([
        { user: { id: 'user-1', name: 'Ana', image: null }, role: { name: 'Developer' } },
      ] as never);
      prisma.taskAssignment.findMany.mockResolvedValue([] as never);
      prisma.timeEntry.groupBy.mockResolvedValue([] as never);

      await service.getTeamMonthly(ORG_ID, '2026-07');

      expect(prisma.timeEntry.groupBy.mock.calls[0][0]?.where).toEqual({
        userId: { in: ['user-1'] },
        status: 'CONFIRMED',
        task: { project: { organizationId: ORG_ID } },
        ...JULY_HOURS,
      });
    });
  });

  describe('velocity: los sprints van por su fecha, como antes', () => {
    it('del 01/07 al 31/07 filtra el inicio y el fin de los sprints por fecha, sin correrlos a las 03:00Z', async () => {
      await service.getVelocity(PROJECT_ID, '2026-07-01', '2026-07-31');

      expect(rawValues(0)).toEqual(
        expect.arrayContaining([new Date('2026-07-01T00:00:00.000Z'), new Date('2026-07-31T00:00:00.000Z')]),
      );
    });
  });
});
