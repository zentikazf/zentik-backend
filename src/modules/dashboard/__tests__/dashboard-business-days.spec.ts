import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { TicketService } from '../../ticket/ticket.service';
import { DashboardService } from '../dashboard.service';

/**
 * #77 R3.1 / R9.1.3 — el dashboard filtra por días de Paraguay y su mes es el de Paraguay.
 *
 * Prisma mockeado: NUNCA toca una base. Jest corre con TZ=UTC, como Railway. Fechas de julio, con bordes de
 * 21:00–24:00 y 00:00–03:00 de Paraguay.
 */
describe('DashboardService — días de Paraguay (#77 R3.1)', () => {
  const ORG_ID = 'org-1';
  const JULY_15 = { gte: new Date('2026-07-15T03:00:00.000Z'), lte: new Date('2026-07-16T02:59:59.999Z') };
  const JULY = { gte: new Date('2026-07-01T03:00:00.000Z'), lte: new Date('2026-08-01T02:59:59.999Z') };

  let prisma: DeepMockProxy<PrismaService>;
  let ticketService: DeepMockProxy<TicketService>;
  let service: DashboardService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    ticketService = mockDeep<TicketService>();
    service = new DashboardService(prisma, ticketService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('desglose de tickets', () => {
    beforeEach(() => {
      prisma.ticket.groupBy.mockResolvedValue([] as never);
      prisma.ticket.findMany.mockResolvedValue([] as never);
    });

    function createdAtFilter() {
      return (prisma.ticket.findMany.mock.calls[0][0]?.where as Prisma.TicketWhereInput).createdAt;
    }

    it('R3.1 / R9.5.3 — filtrar por un día incluye el día de Paraguay entero, también un ticket de las 22:00', async () => {
      const result = await service.getTicketsBreakdown(ORG_ID, { startDate: '2026-07-15', endDate: '2026-07-15' });

      expect(createdAtFilter()).toEqual(JULY_15);
      // 22:00 del 15 en Paraguay = 01:00Z del 16: adentro del rango.
      expect(new Date('2026-07-16T01:00:00Z').getTime()).toBeLessThanOrEqual(JULY_15.lte.getTime());
      expect(result.period).toEqual({ startDate: JULY_15.gte, endDate: JULY_15.lte });
    });

    it('R1.2 — el front viejo manda ISO: se toma tal cual', async () => {
      await service.getTicketsBreakdown(ORG_ID, {
        startDate: '2026-07-15T00:00:00.000Z',
        endDate: '2026-07-15T23:59:59.999Z',
      });

      expect(createdAtFilter()).toEqual({
        gte: new Date('2026-07-15T00:00:00.000Z'),
        lte: new Date('2026-07-15T23:59:59.999Z'),
      });
    });

    it('sin fechas no filtra por rango (histórico completo), como antes', async () => {
      const result = await service.getTicketsBreakdown(ORG_ID, {});

      expect(createdAtFilter()).toBeUndefined();
      expect(result.period).toEqual({ startDate: null, endDate: null });
    });

    it('[TKWAIT-R22] los tickets en espera se cuentan en byStatus.WAITING_CLIENT y en el total de su categoría', async () => {
      const ticket = (id: string, status: string) => ({
        id,
        category: 'SUPPORT_REQUEST',
        status,
        responseDeadline: null,
        resolutionDeadline: null,
        firstResponseAt: null,
        resolvedAt: null,
        slaResponseBreached: false,
        slaResolutionBreached: false,
      });
      prisma.ticket.findMany.mockResolvedValue([ticket('t1', 'WAITING_CLIENT'), ticket('t2', 'OPEN')] as never);

      const result = await service.getTicketsBreakdown(ORG_ID, {});

      const where = prisma.ticket.findMany.mock.calls[0][0]?.where as Prisma.TicketWhereInput;
      expect((where.status as { in: string[] }).in).toEqual(expect.arrayContaining(['WAITING_CLIENT']));
      const support = result.byCategory.SUPPORT_REQUEST;
      expect(support.byStatus.WAITING_CLIENT).toEqual(expect.objectContaining({ count: 1, noSla: 1 }));
      // como antes: los otros estados siguen con su bucket.
      expect(support.byStatus.OPEN.count).toBe(1);
      expect(Object.keys(support.byStatus).sort()).toEqual(['IN_PROGRESS', 'IN_REVIEW', 'OPEN', 'RESOLVED', 'WAITING_CLIENT']);
      expect(support.total).toBe(2);
      expect(result.byCategory.NEW_DEVELOPMENT.byStatus.WAITING_CLIENT.count).toBe(0);
    });
  });

  describe('dashboard gerencial', () => {
    beforeEach(() => {
      prisma.project.findMany.mockResolvedValue([] as never);
      prisma.task.findMany.mockResolvedValue([] as never);
      prisma.organizationMember.findMany.mockResolvedValue([
        { user: { id: 'user-1', name: 'Ana', email: 'ana@x.com', image: null }, role: { id: 'r-1', name: 'Developer' } },
      ] as never);
      prisma.taskAssignment.groupBy.mockResolvedValue([] as never);
      prisma.timeEntry.groupBy.mockResolvedValue([] as never);
      prisma.timeEntry.findMany.mockResolvedValue([] as never);
      ticketService.getOpenTicketsCount.mockResolvedValue({ count: 0 });
    });

    it('R3.1 — el mes de cumplimiento es el de Paraguay: el 31/07 a las 22:30 todavía es julio', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-08-01T01:30:00Z'));

      const result = await service.getManagerialDashboard(ORG_ID, {});

      expect(result.complianceMonth).toEqual({ start: JULY.gte, end: JULY.lte });
    });

    it('R3.1 — las tareas completadas de un día cuentan el día de Paraguay entero', async () => {
      const result = await service.getManagerialDashboard(ORG_ID, { startDate: '2026-07-15', endDate: '2026-07-15' });

      const doneQuery = prisma.task.findMany.mock.calls.find(([args]) => args?.where?.status === 'DONE');
      expect(doneQuery?.[0]?.where?.updatedAt).toEqual(JULY_15);
      expect(result.period).toEqual({ startDate: JULY_15.gte, endDate: JULY_15.lte });
    });

    describe('horas por día de Paraguay (R3.3)', () => {
      /** El 15/07 para las horas: workedOn del 15, o sin workedOn por el día de Paraguay de su startTime. */
      const JULY_15_HOURS = {
        OR: [
          { workedOn: { gte: new Date('2026-07-15T00:00:00.000Z'), lte: new Date('2026-07-15T00:00:00.000Z') } },
          { workedOn: null, startTime: JULY_15 },
        ],
      };

      function hoursWhere() {
        return prisma.timeEntry.findMany.mock.calls[0][0]?.where;
      }

      it('R3.3 — las horas de un día cuentan por workedOn, o sin workedOn por el día de Paraguay de su startTime', async () => {
        await service.getManagerialDashboard(ORG_ID, { startDate: '2026-07-15', endDate: '2026-07-15' });

        expect(hoursWhere()).toMatchObject(JULY_15_HOURS);
        expect(hoursWhere()?.startTime).toBeUndefined();
      });

      it('R1.2 — con un ISO completo, como antes: startTime con esos instantes', async () => {
        await service.getManagerialDashboard(ORG_ID, {
          startDate: '2026-07-15T00:00:00.000Z',
          endDate: '2026-07-15T23:59:59.999Z',
        });

        expect(hoursWhere()?.startTime).toEqual({
          gte: new Date('2026-07-15T00:00:00.000Z'),
          lte: new Date('2026-07-15T23:59:59.999Z'),
        });
        expect(hoursWhere()?.OR).toBeUndefined();
      });

      it('sin fechas no filtra las horas por fecha, como antes', async () => {
        await service.getManagerialDashboard(ORG_ID, {});

        expect(hoursWhere()?.startTime).toBeUndefined();
        expect(hoursWhere()?.OR).toBeUndefined();
      });

      it('R3.3 / R9.1.4 — los minutos del mes de cumplimiento son las horas de julio por workedOn, o por el día de Paraguay de su startTime', async () => {
        jest.useFakeTimers().setSystemTime(new Date('2026-08-01T01:30:00Z')); // 31/07 22:30 en Paraguay

        await service.getManagerialDashboard(ORG_ID, {});

        expect(prisma.timeEntry.groupBy.mock.calls[0][0]?.where).toMatchObject({
          OR: [
            { workedOn: { gte: new Date('2026-07-01T00:00:00.000Z'), lte: new Date('2026-07-31T00:00:00.000Z') } },
            { workedOn: null, startTime: JULY },
          ],
        });
        expect(prisma.timeEntry.groupBy.mock.calls[0][0]?.where?.startTime).toBeUndefined();
      });
    });

    it('R3.4 / R9.1.6 — una tarea que vence hoy no está vencida a las 22:00 de Paraguay; la que venció ayer, sí', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-07-16T01:00:00Z')); // 15/07 22:00 en Paraguay

      await service.getManagerialDashboard(ORG_ID, {});

      // dueDate es la medianoche UTC del día elegido (D7): vencida = anterior a hoy en Paraguay.
      const overdueQuery = prisma.task.findMany.mock.calls.find(([args]) => args?.where?.dueDate);
      const overdue = overdueQuery?.[0]?.where?.dueDate as { lt: Date };
      expect(overdue).toEqual({ lt: new Date('2026-07-15T00:00:00.000Z') });
      expect(new Date('2026-07-15T00:00:00.000Z') < overdue.lt).toBe(false); // vence hoy
      expect(new Date('2026-07-14T00:00:00.000Z') < overdue.lt).toBe(true); // venció ayer
    });
  });
});
