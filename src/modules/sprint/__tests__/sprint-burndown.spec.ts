import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../database/prisma.service';
import { SprintService } from '../sprint.service';

/**
 * #77 R3.2 / R9.1.5 — el burndown del sprint cuenta por día de Paraguay.
 *
 * Las fechas del sprint son las que se eligen al crearlo ('YYYY-MM-DD' → medianoche UTC) y van por la fecha
 * misma, como antes. Los cierres (`updatedAt`) son instantes y se cortan en las 00:00 de Paraguay. Prisma
 * mockeado; Jest corre con TZ=UTC, como Railway.
 */
describe('SprintService.getBurndownData — día de Paraguay (#77 R3.2)', () => {
  const SPRINT_ID = 'sprint-1';

  let prisma: DeepMockProxy<PrismaService>;
  let service: SprintService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    service = new SprintService(prisma, mockDeep<EventEmitter2>());
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function task(id: string, status: string, storyPoints: number, updatedAt: string) {
    return { id, status, storyPoints, createdAt: new Date('2026-07-10T15:00:00Z'), updatedAt: new Date(updatedAt) };
  }

  it('R3.2 / R9.1.5 — un cierre a las 22:00 de Paraguay cuenta en su día, y los días llegan hasta hoy de Paraguay', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-18T01:00:00Z')); // 17/07 22:00 en Paraguay
    prisma.sprint.findUnique.mockResolvedValue({
      id: SPRINT_ID,
      name: 'Sprint 7',
      startDate: new Date('2026-07-14T00:00:00.000Z'), // elegido '2026-07-14'
      endDate: new Date('2026-07-21T00:00:00.000Z'), // elegido '2026-07-21'
      tasks: [
        task('t-b', 'DONE', 2, '2026-07-15T13:00:00Z'), // cerrada el 15 a las 10:00
        task('t-a', 'DONE', 3, '2026-07-16T01:00:00Z'), // cerrada el 15 a las 22:00
        task('t-c', 'TODO', 5, '2026-07-12T15:00:00Z'),
      ],
    } as never);

    const result = await service.getBurndownData(SPRINT_ID);

    // Cada punto es la foto al empezar ese día de Paraguay: los dos cierres del 15 se ven desde el 16. Con el
    // corte UTC, el de las 22:00 recién bajaba el 17, y el 18 aparecía antes de tiempo.
    expect(result.days.map((day) => day.date)).toEqual(['2026-07-14', '2026-07-15', '2026-07-16', '2026-07-17']);
    expect(result.days.map((day) => day.actual)).toEqual([10, 10, 5, 5]);
    // La línea ideal no cambia: 10 puntos en 7 días.
    expect(result.days.map((day) => day.ideal)).toEqual([10, 8.6, 7.1, 5.7]);
  });

  it('un sprint que ya terminó llega hasta su último día, el que se eligió', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-08-10T15:00:00Z'));
    prisma.sprint.findUnique.mockResolvedValue({
      id: SPRINT_ID,
      name: 'Sprint 7',
      startDate: new Date('2026-07-14T00:00:00.000Z'),
      endDate: new Date('2026-07-16T00:00:00.000Z'),
      tasks: [task('t-a', 'DONE', 4, '2026-07-16T01:00:00Z')],
    } as never);

    const result = await service.getBurndownData(SPRINT_ID);

    expect(result.days).toEqual([
      { date: '2026-07-14', ideal: 4, actual: 4 },
      { date: '2026-07-15', ideal: 2, actual: 4 },
      { date: '2026-07-16', ideal: 0, actual: 0 },
    ]);
  });
});
