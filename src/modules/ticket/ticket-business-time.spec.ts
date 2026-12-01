import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { Response } from 'express';
import { DeepMockProxy, mockDeep } from 'jest-mock-extended';
import { PrismaService } from '../../database/prisma.service';
import { AppConfigService } from '../../config/app.config';
import { OutboxService } from '../sync/outbox.service';
import { SlaResolverService } from '../sla/sla-resolver.service';
import { TaskHoursGuardService } from '../task/task-hours-guard.service';
import { TicketClassificationGuardService } from './ticket-classification-guard.service';
import { TicketEventsService } from './ticket-events.service';
import { TicketService } from './ticket.service';
import { TicketController } from './ticket.controller';
import { ListTicketsQueryDto } from './dto/list-tickets-query.dto';

/**
 * #77 — tickets en hora de Paraguay: el filtro de resueltos (R3.1) y el CSV (R4.1).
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

  describe('CSV de tickets (R4.1)', () => {
    const HEADER =
      'ticketNumber,title,client,project,category,criticality,status,createdAt,firstResponseAt,resolvedAt,' +
      'responseOvershoot,resolutionOvershoot,closeReason';

    function ticketRow(createdAt: string, firstResponseAt: string | null, resolvedAt: string | null) {
      return {
        ticketNumber: '20260715-001',
        title: 'Demo',
        category: 'SUPPORT_REQUEST',
        criticality: 'HIGH',
        status: 'RESOLVED',
        createdAt: new Date(createdAt),
        firstResponseAt: firstResponseAt ? new Date(firstResponseAt) : null,
        resolvedAt: resolvedAt ? new Date(resolvedAt) : null,
        resolutionDeadline: null,
        responseDeadline: null,
        closeReason: null,
        client: { name: 'Cliente' },
        project: { name: 'Proyecto' },
      };
    }

    it('R4.1 / R9.1.7 — createdAt, firstResponseAt y resolvedAt van en hora de Paraguay, YYYY-MM-DD HH:mm; los encabezados no cambian', async () => {
      prisma.ticket.findMany.mockResolvedValue([
        // 15/07 22:00, 15/07 23:30 y 16/07 00:00 en Paraguay.
        ticketRow('2026-07-16T01:00:00.000Z', '2026-07-16T02:30:00.000Z', '2026-07-16T03:00:00.000Z'),
        ticketRow('2026-07-15T15:00:00.000Z', null, null),
      ] as never);

      const lines = (await service.exportTicketsCsv(ORG_ID, new ListTicketsQueryDto()))
        .toString('utf8')
        .replace(/^﻿/, '')
        .split('\r\n');

      expect(lines[0]).toBe(HEADER);
      expect(lines[1]).toBe(
        '20260715-001,Demo,Cliente,Proyecto,SUPPORT_REQUEST,HIGH,RESOLVED,2026-07-15 22:00,2026-07-15 23:30,2026-07-16 00:00,,,',
      );
      expect(lines[2]).toBe('20260715-001,Demo,Cliente,Proyecto,SUPPORT_REQUEST,HIGH,RESOLVED,2026-07-15 12:00,,,,,');
    });

    it('R4.1 / R9.1.7 — el nombre del archivo lleva la fecha de Paraguay: a las 22:30 del 15/07 es el 15', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-07-16T01:30:00Z'));
      const ticketService = mockDeep<TicketService>();
      ticketService.exportTicketsCsv.mockResolvedValue(Buffer.from('csv'));
      // Doble puntual de la respuesta de Express: el controller solo usa setHeader y send.
      const res = { setHeader: jest.fn(), send: jest.fn() };

      await new TicketController(ticketService).exportOrgTicketsCsv(
        ORG_ID,
        new ListTicketsQueryDto(),
        res as unknown as Response,
      );

      expect(res.setHeader).toHaveBeenCalledWith(
        'Content-Disposition',
        'attachment; filename="tickets-2026-07-15.csv"',
      );
    });
  });
});
