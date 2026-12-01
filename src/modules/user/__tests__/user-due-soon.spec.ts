import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { PrismaService } from '../../../database/prisma.service';
import { RedisService } from '../../../infrastructure/redis/redis.service';
import { StorageService } from '../../../infrastructure/storage/storage.service';
import { UserService } from '../user.service';

/**
 * #77 R3.4 — "vence pronto" compara fechas a partir de hoy en Paraguay.
 *
 * `dueDate` es una fecha sin hora: llega como medianoche UTC del día elegido (R0.3). Prisma mockeado; Jest corre
 * con TZ=UTC, como Railway.
 */
describe('UserService.getDashboardCards — vence pronto (#77 R3.4)', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let service: UserService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    service = new UserService(prisma, mockDeep<RedisService>(), mockDeep<StorageService>());
    prisma.taskAssignment.count.mockResolvedValue(0 as never);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('R3.4 — a las 22:00 del 15/07 de Paraguay, "vence pronto" va del 15 al 18 por fecha: la que vence hoy sigue adentro', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-16T01:00:00Z'));

    await service.getDashboardCards('user-1');

    // La tercera cuenta es "vence pronto". El plazo sigue siendo de tres días, como antes.
    const dueSoon = prisma.taskAssignment.count.mock.calls[2][0]?.where?.task;
    expect(dueSoon).toMatchObject({
      dueDate: { gte: new Date('2026-07-15T00:00:00.000Z'), lte: new Date('2026-07-18T00:00:00.000Z') },
    });
  });
});
