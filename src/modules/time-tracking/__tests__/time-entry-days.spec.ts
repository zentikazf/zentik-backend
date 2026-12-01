import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { Prisma } from '@prisma/client';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../database/prisma.service';
import { TimeEntryService, TimeReportService, timeEntryDaysWhere } from '../time-tracking.service';

/**
 * #77 R3.3 / R9.1.4 — las horas cuentan por día de Paraguay.
 *
 * Una hora con `workedOn` cuenta por esa fecha, como en facturación. Una sin `workedOn` (las viejas, y las que
 * entran por `POST /time-entries`) cuenta en el día de Paraguay de su `startTime` (decisión 1A del dueño). Un
 * ISO completo sigue como antes: `startTime` con esos instantes (R1.2).
 *
 * Las cargas manuales guardan `startTime` = `workedOn` a las 00:00Z: con los bordes de Paraguay sobre
 * `startTime`, las del día 1 caerían en el mes anterior (la trampa de R3.3). Prisma mockeado; Jest corre con
 * TZ=UTC, como Railway. Fechas de julio, con bordes de 21:00–24:00 y 00:00–03:00 de Paraguay.
 */

type Bound = { gte?: Date; lte?: Date };
type Row = { workedOn: Date | null; startTime: Date };

/** Lo que haría Postgres con la parte de fechas del `where`: un rango nunca matchea NULL. */
function inBound(value: Date | null, bound: Bound | null): boolean {
  if (bound === null) return value === null;
  if (value === null) return false;
  return (!bound.gte || value >= bound.gte) && (!bound.lte || value <= bound.lte);
}

function matches(where: Prisma.TimeEntryWhereInput, row: Row): boolean {
  // Cast puntual: el `where` que arma el filtro solo usa `OR`, `workedOn` y `startTime`.
  const branches = (where.OR ?? [where]) as Array<{ workedOn?: Bound | null; startTime?: Bound }>;
  return branches.some(
    (branch) =>
      (branch.workedOn === undefined || inBound(row.workedOn, branch.workedOn)) &&
      (branch.startTime === undefined || inBound(row.startTime, branch.startTime)),
  );
}

const row = (workedOn: string | null, startTime: string): Row => ({
  workedOn: workedOn ? new Date(`${workedOn}T00:00:00.000Z`) : null,
  startTime: new Date(startTime),
});

/** Julio: las fechas del 1 al 31, y los instantes de las 00:00 de Paraguay del 1 al final del 31. */
const JULY_HOURS = {
  OR: [
    { workedOn: { gte: new Date('2026-07-01T00:00:00.000Z'), lte: new Date('2026-07-31T00:00:00.000Z') } },
    {
      workedOn: null,
      startTime: { gte: new Date('2026-07-01T03:00:00.000Z'), lte: new Date('2026-08-01T02:59:59.999Z') },
    },
  ],
};

describe('timeEntryDaysWhere — horas por día de Paraguay (#77 R3.3)', () => {
  it('R3.3 / R9.1.4 — una carga manual del 1° cuenta en julio, y un timer sin workedOn de las 22:00 del 31 también', () => {
    const july = timeEntryDaysWhere('2026-07-01', '2026-07-31');

    expect(july).toEqual(JULY_HOURS);
    expect(matches(july, row('2026-07-01', '2026-07-01T00:00:00Z'))).toBe(true); // carga manual del 1°
    expect(matches(july, row(null, '2026-08-01T01:00:00Z'))).toBe(true); // timer: 31/07 22:00
    expect(matches(july, row('2026-08-01', '2026-08-01T00:00:00Z'))).toBe(false); // carga manual del 01/08
    expect(matches(july, row('2026-06-30', '2026-06-30T00:00:00Z'))).toBe(false); // carga manual del 30/06
  });

  it('R3.3 — una hora sin workedOn del 1° a las 01:00 de Paraguay (04:00Z) cuenta el 1°; una de las 23:00 del 30/06, no', () => {
    const first = timeEntryDaysWhere('2026-07-01', '2026-07-01');

    expect(matches(first, row(null, '2026-07-01T04:00:00Z'))).toBe(true); // 01/07 01:00
    expect(matches(first, row(null, '2026-07-01T02:00:00Z'))).toBe(false); // 30/06 23:00
  });

  it('R3.3 — con workedOn manda la fecha, no la hora: una carga del 31/07 con startTime del 01/08 cuenta en julio', () => {
    const july = timeEntryDaysWhere('2026-07-01', '2026-07-31');

    expect(matches(july, row('2026-07-31', '2026-08-01T01:00:00Z'))).toBe(true);
    expect(matches(july, row('2026-08-01', '2026-07-31T15:00:00Z'))).toBe(false);
  });

  it('con un solo borde, el otro queda abierto', () => {
    expect(timeEntryDaysWhere('2026-07-15')).toEqual({
      OR: [
        { workedOn: { gte: new Date('2026-07-15T00:00:00.000Z') } },
        { workedOn: null, startTime: { gte: new Date('2026-07-15T03:00:00.000Z') } },
      ],
    });
    expect(timeEntryDaysWhere(undefined, '2026-07-15')).toEqual({
      OR: [
        { workedOn: { lte: new Date('2026-07-15T00:00:00.000Z') } },
        { workedOn: null, startTime: { lte: new Date('2026-07-16T02:59:59.999Z') } },
      ],
    });
  });
});

describe('time-tracking — filtros de horas por día de Paraguay (#77 R3.3)', () => {
  const USER_ID = 'user-1';
  const PROJECT_ID = 'project-1';
  const ISO = { startDate: '2026-07-01T00:00:00.000Z', endDate: '2026-07-31T23:59:59.999Z' };
  const ISO_START_TIME = { startTime: { gte: new Date(ISO.startDate), lte: new Date(ISO.endDate) } };

  let prisma: DeepMockProxy<PrismaService>;
  let entries: TimeEntryService;
  let reports: TimeReportService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    entries = new TimeEntryService(prisma, mockDeep<EventEmitter2>());
    reports = new TimeReportService(prisma);
    prisma.timeEntry.findMany.mockResolvedValue([] as never);
  });

  function where() {
    return prisma.timeEntry.findMany.mock.calls[0][0]?.where;
  }

  describe('GET /time-entries (findByUser)', () => {
    it('R3.3 — del 01/07 al 31/07: cada hora por su workedOn, o por el día de Paraguay de su startTime', async () => {
      await entries.findByUser(USER_ID, { startDate: '2026-07-01', endDate: '2026-07-31' });

      expect(where()).toEqual({ userId: USER_ID, deletedAt: null, ...JULY_HOURS });
    });

    it('R1.2 — con un ISO completo, como antes: startTime con esos instantes', async () => {
      await entries.findByUser(USER_ID, ISO);

      expect(where()).toEqual({ userId: USER_ID, deletedAt: null, ...ISO_START_TIME });
    });

    it('sin fechas no filtra por fecha, como antes', async () => {
      await entries.findByUser(USER_ID, { projectId: PROJECT_ID });

      expect(where()).toEqual({ userId: USER_ID, deletedAt: null, task: { projectId: PROJECT_ID } });
    });
  });

  describe('GET /projects/:projectId/time-report (getProjectReport)', () => {
    it('R3.3 — del 01/07 al 31/07: cada hora por su workedOn, o por el día de Paraguay de su startTime', async () => {
      await reports.getProjectReport(PROJECT_ID, { startDate: '2026-07-01', endDate: '2026-07-31' });

      expect(where()).toEqual({ task: { projectId: PROJECT_ID }, deletedAt: null, ...JULY_HOURS });
    });

    it('R1.2 — con un ISO completo, como antes: startTime con esos instantes', async () => {
      await reports.getProjectReport(PROJECT_ID, ISO);

      expect(where()).toEqual({ task: { projectId: PROJECT_ID }, deletedAt: null, ...ISO_START_TIME });
    });
  });

  describe('GET /users/me/time-report (getUserReport)', () => {
    it('R3.3 — del 01/07 al 31/07: cada hora por su workedOn, o por el día de Paraguay de su startTime', async () => {
      await reports.getUserReport(USER_ID, { startDate: '2026-07-01', endDate: '2026-07-31', projectId: PROJECT_ID });

      expect(where()).toEqual({
        userId: USER_ID,
        deletedAt: null,
        ...JULY_HOURS,
        task: { projectId: PROJECT_ID },
      });
    });

    it('R1.2 — con un ISO completo, como antes: startTime con esos instantes', async () => {
      await reports.getUserReport(USER_ID, ISO);

      expect(where()).toEqual({ userId: USER_ID, deletedAt: null, ...ISO_START_TIME });
    });

    it('sin fechas no filtra por fecha, como antes (así lo pide hoy el dashboard)', async () => {
      await reports.getUserReport(USER_ID, {});

      expect(where()).toEqual({ userId: USER_ID, deletedAt: null });
    });
  });
});
