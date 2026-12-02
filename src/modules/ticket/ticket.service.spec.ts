import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { TicketService } from './ticket.service';
import { PrismaService } from '../../database/prisma.service';
import { TicketEventsService } from './ticket-events.service';
import { AppConfigService } from '../../config/app.config';
import { OutboxService } from '../sync/outbox.service';
import { TaskHoursGuardService } from '../task/task-hours-guard.service';
import { SlaResolverService } from '../sla/sla-resolver.service';
import { CreateAdminTicketDto } from './dto/create-admin-ticket.dto';
import { TicketCategoryDto, TicketCriticalityDto, TicketPriorityDto } from './dto/create-ticket.dto';

// Cast puntual documentado: los getters de AppConfigService son read-only; el mock
// los hace asignables en runtime pero TS sigue viendo el tipo real.
type WritableConfig = { -readonly [K in keyof AppConfigService]: AppConfigService[K] };

/**
 * Tests del gate por categoría del outbox Onnix (feature #13).
 *
 * Scope de la integración Onnix = SOLO tickets de soporte. El admin
 * (`createTicket` / createByAdmin) puede crear cualquier categoría, por eso el
 * call site gatea: solo `SUPPORT_REQUEST` se encola al outbox; `NEW_DEVELOPMENT`
 * y `NEW_PROJECT` NO llaman `enqueueTx`.
 *
 * Prisma MOCKEADO con jest-mock-extended — NUNCA toca DATABASE_URL (prod).
 * Onnix no participa: solo verificamos la llamada (o no-llamada) a
 * `OutboxService.enqueueTx` en el punto de creación admin.
 */
describe('TicketService — gate por categoría del outbox (feature #13)', () => {
  let service: TicketService;
  let prisma: DeepMockProxy<PrismaService>;
  let eventEmitter: DeepMockProxy<EventEmitter2>;
  let events: DeepMockProxy<TicketEventsService>;
  let config: DeepMockProxy<AppConfigService> & WritableConfig;
  let outbox: DeepMockProxy<OutboxService>;
  let hoursGuard: DeepMockProxy<TaskHoursGuardService>;
  let slaResolver: DeepMockProxy<SlaResolverService>;
  let lastTx: DeepMockProxy<Prisma.TransactionClient>;

  const ORG_ID = 'org-test';
  const CLIENT_ID = 'client-1';
  const PROJECT_ID = 'project-1';
  const CREATED_BY = 'user-admin-1';
  const CREATED_TICKET_ID = 'ticket-created-1';

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    eventEmitter = mockDeep<EventEmitter2>();
    events = mockDeep<TicketEventsService>();
    config = mockDeep<AppConfigService>() as DeepMockProxy<AppConfigService> & WritableConfig;
    outbox = mockDeep<OutboxService>();
    hoursGuard = mockDeep<TaskHoursGuardService>();
    slaResolver = mockDeep<SlaResolverService>();

    // Feature #42: default del sistema = cascada APAGADA (mockDeep devolvería un
    // mock truthy si no lo fijamos, activando el path nuevo sin querer).
    config.slaCascadeEnabled = false;

    service = new TicketService(
      prisma,
      eventEmitter,
      events,
      config,
      outbox,
      hoursGuard,
      slaResolver,
    );

    // ── Stubs del camino feliz de createTicket (admin) ──────────────
    // Validaciones previas a la tx.
    prisma.client.findFirst.mockResolvedValue({
      id: CLIENT_ID,
      name: 'Cliente Demo',
      userId: null,
    } as never);
    prisma.project.findFirst.mockResolvedValue({
      id: PROJECT_ID,
      name: 'Proyecto Demo',
      organizationId: ORG_ID,
      createdById: CREATED_BY,
      responsibleId: null,
      members: [],
    } as never);
    // Sin PO/PM extra para los channel members.
    prisma.organizationMember.findMany.mockResolvedValue([] as never);

    // $transaction: ejecutamos el callback con un tx mockeado para recorrer el
    // cuerpo real (incluido el gate del enqueueTx).
    prisma.$transaction.mockImplementation(async (cb: unknown) => runInTx(buildTx(), cb));
  });

  /**
   * Un tx mockeado del camino feliz. `lastNumber` es el número más alto ya emitido hoy (#77 R10.3); sin él,
   * todavía no hay tickets con el prefijo de hoy.
   */
  function buildTx(lastNumber: string | null = null): DeepMockProxy<Prisma.TransactionClient> {
    const tx = mockDeep<Prisma.TransactionClient>();
    tx.task.aggregate.mockResolvedValue({ _max: { position: 0 } } as never);
    tx.boardColumn.findFirst.mockResolvedValue(null as never);
    tx.task.create.mockResolvedValue({ id: 'task-1' } as never);
    tx.channel.create.mockResolvedValue({ id: 'channel-1' } as never);
    // generateTicketNumber: findFirst del número más alto con el prefijo de hoy.
    tx.ticket.findFirst.mockResolvedValue((lastNumber ? { ticketNumber: lastNumber } : null) as never);
    tx.ticket.create.mockResolvedValue({
      id: CREATED_TICKET_ID,
      project: { id: PROJECT_ID, name: 'Proyecto Demo' },
      client: { id: CLIENT_ID, name: 'Cliente Demo' },
      task: { id: 'task-1', title: 't', status: 'BACKLOG' },
      channel: { id: 'channel-1', name: 'c' },
      categoryConfig: null,
    } as never);
    return tx;
  }

  /** Corre el cuerpo de una `$transaction` sobre `tx`, como Prisma. */
  function runInTx(tx: DeepMockProxy<Prisma.TransactionClient>, cb: unknown): Promise<unknown> {
    lastTx = tx; // los tests inspeccionan los args del ticket.create
    return (cb as (t: Prisma.TransactionClient) => Promise<unknown>)(tx);
  }

  function makeDto(category: TicketCategoryDto): CreateAdminTicketDto {
    return {
      title: 'Ticket de prueba',
      description: 'desc',
      category,
      priority: TicketPriorityDto.MEDIUM,
      clientId: CLIENT_ID,
      projectId: PROJECT_ID,
      // sin categoryConfigId → se salta el cálculo de SLA.
    };
  }

  it('SUPPORT_REQUEST: encola TICKET_CREATED en el outbox', async () => {
    await service.createTicket(ORG_ID, makeDto(TicketCategoryDto.SUPPORT_REQUEST), CREATED_BY);

    expect(outbox.enqueueTx).toHaveBeenCalledTimes(1);
    const [, input] = outbox.enqueueTx.mock.calls[0];
    expect(input).toMatchObject({
      eventType: 'TICKET_CREATED',
      aggregateId: CREATED_TICKET_ID,
      organizationId: ORG_ID,
    });
  });

  it('NEW_DEVELOPMENT: NO encola al outbox (fuera del scope Onnix)', async () => {
    await service.createTicket(ORG_ID, makeDto(TicketCategoryDto.NEW_DEVELOPMENT), CREATED_BY);

    expect(outbox.enqueueTx).not.toHaveBeenCalled();
  });

  it('NEW_PROJECT: NO encola al outbox (fuera del scope Onnix)', async () => {
    await service.createTicket(ORG_ID, makeDto(TicketCategoryDto.NEW_PROJECT), CREATED_BY);

    expect(outbox.enqueueTx).not.toHaveBeenCalled();
  });

  // ── Feature #42 (Fase 1): conmutación del motor de SLA ────────────────────
  describe('feature flag SLA_CASCADE_ENABLED', () => {
    it('flag OFF (default): NO invoca la cascada ni escribe las columnas que ESA produce', async () => {
      await service.createTicket(ORG_ID, makeDto(TicketCategoryDto.SUPPORT_REQUEST), CREATED_BY);

      expect(slaResolver.resolveAndCalculateDeadlines).not.toHaveBeenCalled();
      const data = lastTx.ticket.create.mock.calls[0][0].data as Record<string, unknown>;
      expect(data).not.toHaveProperty('slaPolicyId');
      expect(data).not.toHaveProperty('slaSource');
      // `ticketTypeId` no está porque este DTO no lo manda — NO porque el flag lo
      // gatee. Desde #48 T10 el tipo se persiste con el flag apagado (ver el
      // describe de T10 más abajo).
      expect(data).not.toHaveProperty('ticketTypeId');
    });

    it('flag ON: resuelve por cascada y congela slaPolicyId + slaSource + ticketTypeId', async () => {
      config.slaCascadeEnabled = true;
      prisma.ticketType.findFirst.mockResolvedValue({ id: 'type-1' } as never);
      slaResolver.resolveAndCalculateDeadlines.mockResolvedValue({
        policy: { id: 'policy-1' },
        source: 'CONTRACT',
        responseDeadline: new Date('2026-08-03T14:00:00Z'),
        resolutionDeadline: new Date('2026-08-03T20:00:00Z'),
      } as never);

      await service.createTicket(
        ORG_ID,
        { ...makeDto(TicketCategoryDto.SUPPORT_REQUEST), ticketTypeId: 'type-1' },
        CREATED_BY,
      );

      expect(slaResolver.resolveAndCalculateDeadlines).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: ORG_ID,
          clientId: CLIENT_ID,
          projectId: PROJECT_ID,
          ticketTypeId: 'type-1',
        }),
      );
      const data = lastTx.ticket.create.mock.calls[0][0].data as Record<string, unknown>;
      expect(data).toMatchObject({
        slaPolicyId: 'policy-1',
        slaSource: 'CONTRACT',
        ticketTypeId: 'type-1',
        responseDeadline: new Date('2026-08-03T14:00:00Z'),
        resolutionDeadline: new Date('2026-08-03T20:00:00Z'),
      });
    });

    it('flag ON: un tipo de solicitud de OTRA organización se rechaza (scoping)', async () => {
      config.slaCascadeEnabled = true;
      prisma.ticketType.findFirst.mockResolvedValue(null as never);

      await expect(
        service.createTicket(
          ORG_ID,
          { ...makeDto(TicketCategoryDto.SUPPORT_REQUEST), ticketTypeId: 'type-de-otra-org' },
          CREATED_BY,
        ),
      ).rejects.toMatchObject({ code: 'TICKET_TYPE_NOT_FOUND', statusCode: 404 });
      expect(slaResolver.resolveAndCalculateDeadlines).not.toHaveBeenCalled();
    });
  });

  /**
   * ── #48 T10 — el tipo es CLASIFICACIÓN, no salida del motor de SLA ────────
   *
   * Hasta acá el `ticketTypeId` del alta por admin viajaba dentro de
   * `slaCascadeData`: con `SLA_CASCADE_ENABLED` apagado se descartaba en
   * silencio y el ticket nacía sin tipo → condenado al 409 del candado de
   * tipificación (#44) cuando alguien intentara resolverlo. El portal ya se
   * había corregido por lo mismo; el admin quedó atrás.
   *
   * Estos tests corren con el flag APAGADO a propósito (memoria del proyecto:
   * el camino viejo + payload nuevo es donde se colaron los bugs de #42).
   */
  describe('#48 T10 — el tipo se persiste con el flag APAGADO', () => {
    it('flag OFF: el ticketTypeId del staff se guarda (antes se perdía en silencio)', async () => {
      config.slaCascadeEnabled = false;
      prisma.ticketType.findFirst.mockResolvedValue({ id: 'type-1' } as never);

      await service.createTicket(
        ORG_ID,
        { ...makeDto(TicketCategoryDto.SUPPORT_REQUEST), ticketTypeId: 'type-1' },
        CREATED_BY,
      );

      const data = lastTx.ticket.create.mock.calls[0][0].data as Record<string, unknown>;
      expect(data).toMatchObject({ ticketTypeId: 'type-1' });
      // …y la salida del MOTOR sigue gateada por el flag: lo que se sacó del gate
      // es la clasificación, no la cascada.
      expect(data).not.toHaveProperty('slaPolicyId');
      expect(data).not.toHaveProperty('slaSource');
      expect(slaResolver.resolveAndCalculateDeadlines).not.toHaveBeenCalled();
    });

    it('flag OFF: un tipo de OTRA organización se rechaza igual (el scoping no depende del flag)', async () => {
      config.slaCascadeEnabled = false;
      prisma.ticketType.findFirst.mockResolvedValue(null as never);

      await expect(
        service.createTicket(
          ORG_ID,
          { ...makeDto(TicketCategoryDto.SUPPORT_REQUEST), ticketTypeId: 'type-de-otra-org' },
          CREATED_BY,
        ),
      ).rejects.toMatchObject({ code: 'TICKET_TYPE_NOT_FOUND', statusCode: 404 });
    });
  });

  /**
   * ── #48 T10 — criticidad elegida por el EQUIPO (R8.2) ──────────────────────
   *
   * Antes la única fuente era `categoryConfig.criticality`: un alta sin
   * "Categoría SLA" nacía sin criticidad, y el campo "Criticidad" del modal en
   * realidad escribía `priority` (otra columna, otro dominio).
   */
  describe('#48 T10 — criticidad del staff', () => {
    it('persiste la criticidad que mandó el equipo', async () => {
      config.slaCascadeEnabled = false;
      slaResolver.findLegacySlaConfig.mockResolvedValue(null as never);

      await service.createTicket(
        ORG_ID,
        { ...makeDto(TicketCategoryDto.SUPPORT_REQUEST), criticality: TicketCriticalityDto.CRITICAL },
        CREATED_BY,
      );

      const data = lastTx.ticket.create.mock.calls[0][0].data as Record<string, unknown>;
      expect(data).toMatchObject({ criticality: 'CRITICAL' });
      // Sigue siendo un campo DISTINTO de `priority` (el modal viejo confundía los dos).
      expect(data).toMatchObject({ priority: 'MEDIUM' });
    });

    it('la criticidad del equipo GANA sobre la derivada de la categoría SLA', async () => {
      config.slaCascadeEnabled = false;
      slaResolver.findLegacySlaConfig.mockResolvedValue(null as never);
      prisma.ticketCategoryConfig.findFirst.mockResolvedValue({
        id: 'cat-1',
        criticality: 'LOW',
      } as never);

      await service.createTicket(
        ORG_ID,
        {
          ...makeDto(TicketCategoryDto.SUPPORT_REQUEST),
          categoryConfigId: 'cat-1',
          criticality: TicketCriticalityDto.HIGH,
        },
        CREATED_BY,
      );

      const data = lastTx.ticket.create.mock.calls[0][0].data as Record<string, unknown>;
      expect(data).toMatchObject({ criticality: 'HIGH', categoryConfigId: 'cat-1' });
    });

    it('sin criticidad en el DTO manda la categoría SLA (comportamiento previo intacto)', async () => {
      config.slaCascadeEnabled = false;
      slaResolver.findLegacySlaConfig.mockResolvedValue(null as never);
      prisma.ticketCategoryConfig.findFirst.mockResolvedValue({
        id: 'cat-1',
        criticality: 'LOW',
      } as never);

      await service.createTicket(
        ORG_ID,
        { ...makeDto(TicketCategoryDto.SUPPORT_REQUEST), categoryConfigId: 'cat-1' },
        CREATED_BY,
      );

      const data = lastTx.ticket.create.mock.calls[0][0].data as Record<string, unknown>;
      expect(data).toMatchObject({ criticality: 'LOW' });
    });

    /**
     * El bug de "payload nuevo + camino viejo": el gate del path legacy era
     * `else if (categoryConfig)`. Con el flag apagado, una criticidad suelta (sin
     * categoría SLA) no entraba ni a la cascada ni al path legacy → el ticket se
     * guardaba SIN deadlines, en silencio y para siempre (se congelan al crear).
     * Ahora el gate es `criticality`, espejo de la corrección ya aplicada al portal.
     */
    it('flag OFF + criticidad SIN categoría SLA: calcula deadlines por el path legacy', async () => {
      config.slaCascadeEnabled = false;
      slaResolver.findLegacySlaConfig.mockResolvedValue({
        responseTimeMinutes: 60,
        resolutionTimeMinutes: 240,
      } as never);
      prisma.businessHoursConfig.findUnique.mockResolvedValue(null as never);
      prisma.holiday.findMany.mockResolvedValue([] as never);

      await service.createTicket(
        ORG_ID,
        { ...makeDto(TicketCategoryDto.SUPPORT_REQUEST), criticality: TicketCriticalityDto.HIGH },
        CREATED_BY,
      );

      expect(slaResolver.findLegacySlaConfig).toHaveBeenCalledWith(ORG_ID, 'HIGH');
      const data = lastTx.ticket.create.mock.calls[0][0].data as Record<string, unknown>;
      expect(data.responseDeadline).toBeInstanceOf(Date);
      expect(data.resolutionDeadline).toBeInstanceOf(Date);
    });

    it('flag ON: la criticidad del equipo viaja a la cascada (paso 4)', async () => {
      config.slaCascadeEnabled = true;
      slaResolver.resolveAndCalculateDeadlines.mockResolvedValue({
        policy: { id: 'policy-1' },
        source: 'CRITICALITY',
        responseDeadline: null,
        resolutionDeadline: null,
      } as never);

      await service.createTicket(
        ORG_ID,
        { ...makeDto(TicketCategoryDto.SUPPORT_REQUEST), criticality: TicketCriticalityDto.CRITICAL },
        CREATED_BY,
      );

      expect(slaResolver.resolveAndCalculateDeadlines).toHaveBeenCalledWith(
        expect.objectContaining({ criticality: 'CRITICAL' }),
      );
    });
  });

  // ── Feature #42 (Fase 2.1): declaración del cliente ───────────────────────
  describe('el alta por ADMIN no produce declaración del cliente', () => {
    it('NO escribe reportedTicketTypeId / reportedCriticality (quedan null)', async () => {
      config.slaCascadeEnabled = true;
      prisma.ticketType.findFirst.mockResolvedValue({ id: 'type-1' } as never);
      slaResolver.resolveAndCalculateDeadlines.mockResolvedValue({
        policy: { id: 'policy-1' },
        source: 'CONTRACT',
        responseDeadline: null,
        resolutionDeadline: null,
      } as never);

      await service.createTicket(
        ORG_ID,
        { ...makeDto(TicketCategoryDto.SUPPORT_REQUEST), ticketTypeId: 'type-1' },
        CREATED_BY,
      );

      const data = lastTx.ticket.create.mock.calls[0][0].data as Record<string, unknown>;
      // el equipo sí clasifica…
      expect(data).toMatchObject({ ticketTypeId: 'type-1' });
      // …pero no hay cliente declarando nada
      expect(data).not.toHaveProperty('reportedTicketTypeId');
      expect(data).not.toHaveProperty('reportedCriticality');
    });
  });

  // ── #77 R10.3: número de ticket ───────────────────────────────────────────
  describe('#77 R10.3 — si el número de ticket choca, el alta se reintenta', () => {
    /** La violación de unicidad que devuelve Prisma; `target` viene como lista de columnas o como nombre del índice. */
    function uniqueViolation(target: string[] | string) {
      return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target },
      });
    }

    /** Cada `$transaction`, en orden, corre sobre el tx que sigue de `txs`. */
    function transactionsOn(...txs: DeepMockProxy<Prisma.TransactionClient>[]) {
      for (const tx of txs) prisma.$transaction.mockImplementationOnce(async (cb: unknown) => runInTx(tx, cb));
    }

    beforeEach(() => {
      jest.useFakeTimers().setSystemTime(new Date('2026-07-15T15:00:00Z')); // 15/07 12:00 en Paraguay
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('un alta normal corre una sola transacción y sale con el primer número del día', async () => {
      const tx = buildTx();
      transactionsOn(tx);

      const ticket = await service.createTicket(ORG_ID, makeDto(TicketCategoryDto.SUPPORT_REQUEST), CREATED_BY);

      expect(ticket.id).toBe(CREATED_TICKET_ID);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(tx.ticket.create.mock.calls[0][0].data).toMatchObject({ ticketNumber: '20260715-001' });
    });

    it('el choque: el primer intento falla por unicidad y el segundo sale con el siguiente número', async () => {
      const first = buildTx();
      first.ticket.create.mockRejectedValue(uniqueViolation(['organization_id', 'ticket_number']));
      const second = buildTx('20260715-001'); // el otro alta ya se guardó con el -001
      transactionsOn(first, second);

      const ticket = await service.createTicket(ORG_ID, makeDto(TicketCategoryDto.SUPPORT_REQUEST), CREATED_BY);

      expect(ticket.id).toBe(CREATED_TICKET_ID);
      expect(prisma.$transaction).toHaveBeenCalledTimes(2);
      expect(first.ticket.create.mock.calls[0][0].data).toMatchObject({ ticketNumber: '20260715-001' });
      expect(second.ticket.create.mock.calls[0][0].data).toMatchObject({ ticketNumber: '20260715-002' });
      // El aviso al outbox sale una sola vez, por el alta que quedó.
      expect(outbox.enqueueTx).toHaveBeenCalledTimes(1);
    });

    it('si choca en el intento y en los 5 reintentos, da un 409 TICKET_NUMBER_CONFLICT, no un 500', async () => {
      const txs = Array.from({ length: 6 }, () => {
        const tx = buildTx();
        tx.ticket.create.mockRejectedValue(uniqueViolation('tickets_organization_id_ticket_number_key'));
        return tx;
      });
      transactionsOn(...txs);

      const error = await service
        .createTicket(ORG_ID, makeDto(TicketCategoryDto.SUPPORT_REQUEST), CREATED_BY)
        .catch((e: unknown) => e);

      expect(error).toMatchObject({ code: 'TICKET_NUMBER_CONFLICT', statusCode: 409 });
      expect(prisma.$transaction).toHaveBeenCalledTimes(6);
    });

    it('otra violación de unicidad no es del número: no se reintenta y sale tal cual', async () => {
      const tx = buildTx();
      const channelConflict = uniqueViolation(['channel_id']);
      tx.ticket.create.mockRejectedValue(channelConflict);
      transactionsOn(tx);

      await expect(
        service.createTicket(ORG_ID, makeDto(TicketCategoryDto.SUPPORT_REQUEST), CREATED_BY),
      ).rejects.toBe(channelConflict);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });
  });
});

/**
 * Feature #42 — Fase 2.1: el panel interno ve la clasificación COMPLETA.
 *
 * Prisma MOCKEADO (jest-mock-extended). NUNCA toca DATABASE_URL (prod).
 *
 * Lo que custodian estos tests: el bloque de clasificación (`ticketType`,
 * `reportedTicketType`, `slaPolicy`, `categoryConfig`) es UNO SOLO y viaja en las
 * rutas que alimentan el panel. Antes eran 4 copias sueltas del mismo select y
 * agregar un campo en una sola era el bug esperando a pasar.
 */
describe('TicketService — clasificación en el detalle del panel (#42 Fase 2.1)', () => {
  let service: TicketService;
  let prisma: DeepMockProxy<PrismaService>;

  const ORG_ID = 'org-test';
  const TICKET_ID = 'ticket-1';

  /** Forma esperada del bloque compartido. */
  const CLASSIFICATION = {
    ticketType: { select: { id: true, name: true } },
    reportedTicketType: { select: { id: true, name: true } },
    slaPolicy: {
      select: {
        id: true,
        name: true,
        criticality: true,
        firstResponseHours: true,
        resolutionHours: true,
      },
    },
    categoryConfig: { select: { id: true, name: true, criticality: true } },
  };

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
  });

  it('getTicketDetail trae tipo tipificado, tipo reportado, política de SLA y categoría interna', async () => {
    prisma.ticket.findUnique.mockResolvedValue({
      id: TICKET_ID,
      criticality: 'HIGH',
      reportedCriticality: 'MEDIUM',
      slaSource: 'CONTRACT',
      ticketType: { id: 'type-error', name: 'Error del sistema' },
      reportedTicketType: { id: 'type-consulta', name: 'Consulta' },
      slaPolicy: {
        id: 'policy-1',
        name: 'Crítico contrato',
        criticality: 'HIGH',
        firstResponseHours: 2,
        resolutionHours: 8,
      },
      categoryConfig: { id: 'cfg-1', name: 'Bug productivo', criticality: 'HIGH' },
    } as never);

    await expect(service.getTicketDetail(TICKET_ID)).resolves.toMatchObject({
      ticketType: { id: 'type-error', name: 'Error del sistema' },
      reportedTicketType: { id: 'type-consulta', name: 'Consulta' },
      reportedCriticality: 'MEDIUM',
      slaSource: 'CONTRACT',
      slaPolicy: { id: 'policy-1', firstResponseHours: 2, resolutionHours: 8 },
      categoryConfig: { id: 'cfg-1', name: 'Bug productivo' },
    });
    expect(prisma.ticket.findUnique.mock.calls[0][0].include).toMatchObject(CLASSIFICATION);
  });

  it('el listado de la org y el del proyecto usan el MISMO bloque de clasificación', async () => {
    prisma.ticket.findMany.mockResolvedValue([] as never);
    prisma.ticket.count.mockResolvedValue(0 as never);

    await service.getOrgTickets(ORG_ID, {});
    await service.getProjectTickets('project-1');

    expect(prisma.ticket.findMany.mock.calls[0][0]!.include).toMatchObject(CLASSIFICATION);
    expect(prisma.ticket.findMany.mock.calls[1][0]!.include).toMatchObject(CLASSIFICATION);
  });
});
