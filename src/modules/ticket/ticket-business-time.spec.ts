import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { DeepMockProxy, mockDeep } from 'jest-mock-extended';
import { PrismaService } from '../../database/prisma.service';
import { AppConfigService } from '../../config/app.config';
import { OutboxService } from '../sync/outbox.service';
import { SlaResolverService } from '../sla/sla-resolver.service';
import { TaskHoursGuardService } from '../task/task-hours-guard.service';
import { TicketClassificationGuardService } from './ticket-classification-guard.service';
import { TicketEventsService } from './ticket-events.service';
import { TicketService } from './ticket.service';
import { ListTicketsQueryDto } from './dto/list-tickets-query.dto';

/**
 * #77 — tickets en hora de Paraguay: el filtro de resueltos (R3.1).
 *
 * Prisma mockeado: NUNCA toca una base. Jest corre con TZ=UTC, como Railway. Fechas de julio, con bordes de
 * 21:00–24:00 y 00:00–03:00 de Paraguay.
 */
describe('TicketService — hora de Paraguay (#77)', () => {
  const ORG_ID = 'org-1';

  let prisma: DeepMockProxy<PrismaService>;
  let service: TicketService;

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
      mockDeep<TicketClassificationGuardService>(),
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('resolvedFrom / resolvedTo (R3.1)', () => {
    function resolvedAt(query: Partial<ListTicketsQueryDto>): Prisma.TicketWhereInput['resolvedAt'] {
      return service['buildOrgTicketsWhere'](ORG_ID, query as ListTicketsQueryDto).resolvedAt;
    }

    it("R3.1 — 'YYYY-MM-DD' son días de Paraguay y el último entra entero: un ticket resuelto el 31 a las 22:30 está", () => {
      expect(resolvedAt({ resolvedFrom: '2026-07-01', resolvedTo: '2026-07-31' })).toEqual({
        gte: new Date('2026-07-01T03:00:00.000Z'),
        lte: new Date('2026-08-01T02:59:59.999Z'),
      });
    });

    it('R1.2 — un ISO completo se toma tal cual, como antes', () => {
      expect(
        resolvedAt({ resolvedFrom: '2026-07-01T00:00:00.000Z', resolvedTo: '2026-07-31T23:59:59.999Z' }),
      ).toEqual({ gte: new Date('2026-07-01T00:00:00.000Z'), lte: new Date('2026-07-31T23:59:59.999Z') });
    });

    it('solo desde, solo hasta o ninguno, como antes', () => {
      expect(resolvedAt({ resolvedFrom: '2026-07-15' })).toEqual({ gte: new Date('2026-07-15T03:00:00.000Z') });
      expect(resolvedAt({ resolvedTo: '2026-07-15' })).toEqual({ lte: new Date('2026-07-16T02:59:59.999Z') });
      expect(resolvedAt({})).toBeUndefined();
    });
  });
});
