import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { PrismaService } from '../../../database/prisma.service';
import { CalendarService } from '../calendar.service';

/**
 * #77 R3.1 / R9.1.3 — el calendario usa el mes de Paraguay e incluye su último día.
 *
 * Dos tipos de fecha en la misma consulta (R0.3): las reuniones son instantes y se cortan en las 00:00 de
 * Paraguay; los vencimientos de tareas (`dueDate`) y las fechas de los sprints son fechas y van por la fecha
 * misma. Prisma mockeado; Jest corre con TZ=UTC, como Railway.
 */
describe('CalendarService.getEvents — días de Paraguay (#77 R3.1)', () => {
  const USER_ID = 'user-1';
  /** Julio de Paraguay para las reuniones: de sus 00:00 (03:00Z) al último milisegundo del 31. */
  const JULY_INSTANTS = { gte: new Date('2026-07-01T03:00:00.000Z'), lte: new Date('2026-08-01T02:59:59.999Z') };
  /** Julio por calendario para las fechas: del 1 al 31, a medianoche UTC como se guardan. */
  const JULY_DATES = { gte: new Date('2026-07-01T00:00:00.000Z'), lte: new Date('2026-07-31T00:00:00.000Z') };

  let prisma: DeepMockProxy<PrismaService>;
  let service: CalendarService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    service = new CalendarService(prisma);
    prisma.task.findMany.mockResolvedValue([] as never);
    prisma.sprint.findMany.mockResolvedValue([] as never);
    prisma.meeting.findMany.mockResolvedValue([] as never);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function filters() {
    return {
      meetings: prisma.meeting.findMany.mock.calls[0][0]?.where?.date,
      dueDates: prisma.task.findMany.mock.calls[0][0]?.where?.dueDate,
      sprints: prisma.sprint.findMany.mock.calls[0][0]?.where?.OR,
    };
  }

  it('R3.1 — sin rango toma el mes de Paraguay con el último día entero: entra una reunión del 31 a la tarde', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-31T23:00:00Z')); // 31/07 20:00 en Paraguay

    await service.getEvents(USER_ID);

    expect(filters().meetings).toEqual(JULY_INSTANTS);
    expect(filters().dueDates).toEqual(JULY_DATES);
  });

  it('R3.1 — el 31/07 a las 22:00 de Paraguay el mes todavía es julio', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-08-01T01:00:00Z'));

    await service.getEvents(USER_ID);

    expect(filters().meetings).toEqual(JULY_INSTANTS);
    expect(filters().dueDates).toEqual(JULY_DATES);
  });

  it("R3.1 — un rango 'YYYY-MM-DD' del 01/07 al 31/07 es julio entero", async () => {
    await service.getEvents(USER_ID, '2026-07-01', '2026-07-31');

    expect(filters().meetings).toEqual(JULY_INSTANTS);
    expect(filters().dueDates).toEqual(JULY_DATES);
  });

  it('R1.2 — el front viejo manda ISO: las reuniones van tal cual y las fechas por su fecha UTC', async () => {
    // Lo que manda hoy `calendar/page.tsx` desde Paraguay: medianoche local del 1 y del 31.
    await service.getEvents(USER_ID, '2026-07-01T03:00:00.000Z', '2026-07-31T03:00:00.000Z');

    expect(filters().meetings).toEqual({
      gte: new Date('2026-07-01T03:00:00.000Z'),
      lte: new Date('2026-07-31T03:00:00.000Z'),
    });
    expect(filters().dueDates).toEqual(JULY_DATES);
  });

  it('los sprints van por su fecha, como los vencimientos', async () => {
    await service.getEvents(USER_ID, '2026-07-01', '2026-07-31');

    expect(filters().sprints).toEqual([{ startDate: JULY_DATES }, { endDate: JULY_DATES }]);
  });
});
