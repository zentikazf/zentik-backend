import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../database/prisma.service';
import { MeetingService } from '../meeting.service';

/**
 * #77 R3.1 — las reuniones de un proyecto se filtran por días de Paraguay.
 *
 * El horario de una reunión es un instante (R0.3). Prisma mockeado; Jest corre con TZ=UTC, como Railway.
 */
describe('MeetingService.findByProject — días de Paraguay (#77 R3.1)', () => {
  const PROJECT_ID = 'project-1';

  let prisma: DeepMockProxy<PrismaService>;
  let service: MeetingService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    service = new MeetingService(prisma, mockDeep<EventEmitter2>());
    prisma.meeting.findMany.mockResolvedValue([] as never);
  });

  function where() {
    return prisma.meeting.findMany.mock.calls[0][0]?.where;
  }

  it("R3.1 — 'YYYY-MM-DD' del 15 al 15: de las 00:00 de Paraguay hasta el final del día, también una reunión de las 22:30", async () => {
    await service.findByProject(PROJECT_ID, '2026-07-15', '2026-07-15');

    expect(where()).toEqual({
      projectId: PROJECT_ID,
      date: { gte: new Date('2026-07-15T03:00:00.000Z'), lte: new Date('2026-07-16T02:59:59.999Z') },
    });
  });

  it('R1.2 — el front viejo manda ISO: se toma tal cual', async () => {
    await service.findByProject(PROJECT_ID, '2026-07-01T03:00:00.000Z', '2026-08-01T02:59:59.000Z');

    expect(where()).toEqual({
      projectId: PROJECT_ID,
      date: { gte: new Date('2026-07-01T03:00:00.000Z'), lte: new Date('2026-08-01T02:59:59.000Z') },
    });
  });

  it('solo desde, solo hasta o sin rango, como antes', async () => {
    await service.findByProject(PROJECT_ID, '2026-07-15');
    await service.findByProject(PROJECT_ID, undefined, '2026-07-15');
    await service.findByProject(PROJECT_ID);

    const wheres = prisma.meeting.findMany.mock.calls.map(([args]) => args?.where);
    expect(wheres).toEqual([
      { projectId: PROJECT_ID, date: { gte: new Date('2026-07-15T03:00:00.000Z') } },
      { projectId: PROJECT_ID, date: { lte: new Date('2026-07-16T02:59:59.999Z') } },
      { projectId: PROJECT_ID },
    ]);
  });
});
