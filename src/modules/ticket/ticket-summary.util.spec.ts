import { SummaryTicket, summarizeTickets } from './ticket-summary.util';

/**
 * Soporte (BC3) — la cuenta del resumen, sin Prisma: totales, medianas, por estado, por día, por cliente y
 * por asesor sobre una lista de tickets ya filtrada. Jest corre con TZ=UTC; los días son de Paraguay (UTC−3).
 */
describe('summarizeTickets — cuenta del resumen de Soporte (BC3)', () => {
  const RANGE = { from: '2026-11-14', to: '2026-11-17', days: 4 };
  const MIN = 60_000;

  const ANA = { id: 'u-ana', name: 'Ana', image: 'https://img/ana.png' };
  const BETO = { id: 'u-beto', name: 'Beto', image: null };

  function at(iso: string, plusMinutes = 0): Date {
    return new Date(new Date(iso).getTime() + plusMinutes * MIN);
  }

  function ticket(overrides: Partial<SummaryTicket>): SummaryTicket {
    return {
      createdAt: at('2026-11-14T12:00:00.000Z'),
      status: 'OPEN',
      firstResponseAt: null,
      resolvedAt: null,
      responseDeadline: null,
      resolutionDeadline: null,
      slaResponseBreached: false,
      slaResolutionBreached: false,
      closeReason: null,
      clientId: 'c-acme',
      client: { name: 'Acme' },
      task: null,
      ...overrides,
    };
  }

  function assigned(...users: Array<typeof ANA | typeof BETO>): SummaryTicket['task'] {
    return { assignments: users.map((user) => ({ user })) };
  }

  /**
   * Siete tickets del 14 al 17/11. El primero se creó el 16/11 a las 02:30 UTC: en Paraguay son las 23:30 del 15.
   */
  const FIXTURE: SummaryTicket[] = [
    ticket({
      createdAt: at('2026-11-16T02:30:00.000Z'),
      status: 'OPEN',
      firstResponseAt: at('2026-11-16T02:30:00.000Z', 10),
      responseDeadline: at('2026-11-16T04:30:00.000Z'),
      slaResponseBreached: true,
      clientId: 'c-beta',
      client: { name: 'Beta' },
      task: assigned(ANA, BETO),
    }),
    ticket({
      createdAt: at('2026-11-14T12:00:00.000Z'),
      status: 'RESOLVED',
      firstResponseAt: at('2026-11-14T12:00:00.000Z', 30),
      resolvedAt: at('2026-11-14T12:00:00.000Z', 120),
      responseDeadline: at('2026-11-14T14:00:00.000Z'),
      resolutionDeadline: at('2026-11-15T12:00:00.000Z'),
      task: assigned(ANA),
    }),
    ticket({
      createdAt: at('2026-11-15T15:00:00.000Z'),
      status: 'RESOLVED',
      firstResponseAt: at('2026-11-15T15:00:00.000Z', 60),
      resolvedAt: at('2026-11-15T15:00:00.000Z', 300),
      resolutionDeadline: at('2026-11-15T17:00:00.000Z'),
      slaResolutionBreached: true,
      task: assigned(BETO),
    }),
    ticket({
      createdAt: at('2026-11-17T10:00:00.000Z'),
      status: 'IN_PROGRESS',
      clientId: 'c-zeta',
      client: { name: 'Zeta' },
    }),
    ticket({
      createdAt: at('2026-11-17T11:00:00.000Z'),
      status: 'CLOSED',
      clientId: 'c-beta',
      client: { name: 'Beta' },
      task: { assignments: [] },
    }),
    ticket({
      createdAt: at('2026-11-14T13:00:00.000Z'),
      status: 'OPEN',
      clientId: 'c-zeta',
      client: { name: 'Zeta' },
    }),
    ticket({
      createdAt: at('2026-11-17T12:00:00.000Z'),
      status: 'IN_REVIEW',
      firstResponseAt: at('2026-11-17T12:00:00.000Z', 20),
      task: assigned(BETO),
    }),
  ];

  it('el período es el pedido', () => {
    expect(summarizeTickets(FIXTURE, RANGE, 4, 12).period).toEqual({ from: '2026-11-14', to: '2026-11-17' });
  });

  it('totales: ingresados, anteriores, resueltos, mensajes, con SLA, vencidos, vencidos abiertos y en plazo', () => {
    expect(summarizeTickets(FIXTURE, RANGE, 4, 12).totals).toEqual({
      created: 7,
      previousCreated: 4,
      resolved: 2,
      messages: 12,
      withSla: 3,
      breached: 2,
      breachedOpen: 1,
      onTime: 1,
      closedByInactivity: 0,
      // Un En curso y un Nuevo sin tarea; el Cancelado sin asignados ya no espera a nadie.
      unassignedOpen: 2,
      // Primera respuesta: 10, 20, 30 y 60 minutos → (20 + 30) / 2.
      firstResponseMedianMinutes: 25,
      // Resolución, solo los RESOLVED: 120 y 300 minutos.
      resolutionMedianMinutes: 210,
    });
  });

  it('medianas: con cantidad impar la del medio, con par el promedio redondeado, y null sin datos', () => {
    const odd = [10, 60, 30].map((minutes) =>
      ticket({
        status: 'RESOLVED',
        firstResponseAt: at('2026-11-14T12:00:00.000Z', minutes),
        resolvedAt: at('2026-11-14T12:00:00.000Z', minutes * 2),
      }),
    );
    expect(summarizeTickets(odd, RANGE, 0, 0).totals).toMatchObject({
      firstResponseMedianMinutes: 30,
      resolutionMedianMinutes: 60,
    });

    // 1 y 2 minutos → 1,5 → 2.
    const even = [1, 2].map((minutes) => ticket({ firstResponseAt: at('2026-11-14T12:00:00.000Z', minutes) }));
    expect(summarizeTickets(even, RANGE, 0, 0).totals.firstResponseMedianMinutes).toBe(2);

    // Un ticket resuelto sin resolvedAt (dato viejo) no entra en la mediana de resolución.
    const none = [ticket({ status: 'RESOLVED' }), ticket({ status: 'OPEN' })];
    expect(summarizeTickets(none, RANGE, 0, 0).totals).toMatchObject({
      firstResponseMedianMinutes: null,
      resolutionMedianMinutes: null,
    });
  });

  it('por estado: cada estado con su cantidad y los que faltan en cero', () => {
    expect(summarizeTickets(FIXTURE, RANGE, 0, 0).byStatus).toEqual({
      OPEN: 2,
      IN_PROGRESS: 1,
      IN_REVIEW: 1,
      RESOLVED: 2,
      CLOSED: 1,
      WAITING_CLIENT: 0,
    });
    expect(summarizeTickets([], RANGE, 0, 0).byStatus).toEqual({
      OPEN: 0,
      IN_PROGRESS: 0,
      IN_REVIEW: 0,
      RESOLVED: 0,
      CLOSED: 0,
      WAITING_CLIENT: 0,
    });
  });

  it('por día: todos los días del período, los vacíos en cero, por el día de Paraguay en que se creó (el de las 02:30 UTC del 16 cae el 15)', () => {
    expect(summarizeTickets(FIXTURE, RANGE, 0, 0).byDay).toEqual([
      { day: '2026-11-14', created: 2, resolved: 1, breached: 0, resolvedNotBreached: 1 },
      { day: '2026-11-15', created: 2, resolved: 1, breached: 2, resolvedNotBreached: 0 },
      { day: '2026-11-16', created: 0, resolved: 0, breached: 0, resolvedNotBreached: 0 },
      { day: '2026-11-17', created: 3, resolved: 0, breached: 0, resolvedNotBreached: 0 },
    ]);
  });

  it('por día: los resueltos sin SLA vencido van aparte, para que vencidos, resueltos y el resto sumen lo ingresado sin contar dos veces al resuelto tarde', () => {
    const byDay = summarizeTickets(FIXTURE, RANGE, 0, 0).byDay;

    // El 14: uno resuelto en plazo. El 15: el resuelto se resolvió tarde, así que cuenta como vencido y no como resuelto.
    expect(byDay.map((d) => [d.day, d.resolvedNotBreached])).toEqual([
      ['2026-11-14', 1],
      ['2026-11-15', 0],
      ['2026-11-16', 0],
      ['2026-11-17', 0],
    ]);
    for (const d of byDay) expect(d.breached + d.resolvedNotBreached).toBeLessThanOrEqual(d.created);
  });

  it('por día: un mes entero sin tickets son 30 días en cero', () => {
    const byDay = summarizeTickets([], { from: '2026-11-01', to: '2026-11-30', days: 30 }, 0, 0).byDay;

    expect(byDay).toHaveLength(30);
    expect(byDay[0]).toEqual({ day: '2026-11-01', created: 0, resolved: 0, breached: 0, resolvedNotBreached: 0 });
    expect(byDay[29]).toEqual({ day: '2026-11-30', created: 0, resolved: 0, breached: 0, resolvedNotBreached: 0 });
  });

  it('por cliente: todos, por cantidad de mayor a menor y después por nombre', () => {
    expect(summarizeTickets(FIXTURE, RANGE, 0, 0).byClient).toEqual([
      { clientId: 'c-acme', name: 'Acme', count: 3 },
      { clientId: 'c-beta', name: 'Beta', count: 2 },
      { clientId: 'c-zeta', name: 'Zeta', count: 2 },
    ]);
  });

  it('por asesor: un ticket con dos asesores cuenta para los dos, por cantidad, y "Sin asignar" (userId null) al final aunque tenga más', () => {
    expect(summarizeTickets(FIXTURE, RANGE, 0, 0).byAssignee).toEqual([
      // Beto: 10, 20 y 60 minutos; sus dos tickets con SLA vencieron.
      { userId: 'u-beto', name: 'Beto', image: null, count: 3, firstResponseMedianMinutes: 20, onTimePct: 0 },
      // Ana: 10 y 30 minutos; de sus dos tickets con SLA, uno en plazo.
      {
        userId: 'u-ana',
        name: 'Ana',
        image: 'https://img/ana.png',
        count: 2,
        firstResponseMedianMinutes: 20,
        onTimePct: 50,
      },
      // Sin tarea o con la tarea sin asignados; ninguno con SLA → onTimePct null.
      { userId: null, name: null, image: null, count: 3, firstResponseMedianMinutes: null, onTimePct: null },
    ]);
  });

  it('por asesor: sin tickets sin asignar no hay fila "Sin asignar", y el porcentaje en plazo va redondeado', () => {
    const sla = { responseDeadline: at('2026-11-14T14:00:00.000Z') };
    const tickets = [
      ticket({ ...sla, task: assigned(ANA) }),
      ticket({ ...sla, task: assigned(ANA) }),
      ticket({ ...sla, slaResponseBreached: true, task: assigned(ANA) }),
    ];

    expect(summarizeTickets(tickets, RANGE, 0, 0).byAssignee).toEqual([
      { userId: 'u-ana', name: 'Ana', image: 'https://img/ana.png', count: 3, firstResponseMedianMinutes: null, onTimePct: 67 },
    ]);
  });

  it('falta por asignar: los abiertos sin responsable, y no los resueltos, los cancelados ni los asignados', () => {
    const tickets = [
      ticket({ status: 'OPEN' }),
      ticket({ status: 'IN_PROGRESS', task: { assignments: [] } }),
      ticket({ status: 'WAITING_CLIENT' }),
      ticket({ status: 'RESOLVED' }),
      ticket({ status: 'CLOSED' }),
      ticket({ status: 'OPEN', task: assigned(ANA) }),
    ];

    expect(summarizeTickets(tickets, RANGE, 0, 0).totals.unassignedOpen).toBe(3);
  });

  it('sin tickets: todo en cero, medianas null y listas vacías', () => {
    const summary = summarizeTickets([], RANGE, 5, 0);

    expect(summary.totals).toEqual({
      created: 0,
      previousCreated: 5,
      resolved: 0,
      messages: 0,
      withSla: 0,
      breached: 0,
      breachedOpen: 0,
      onTime: 0,
      closedByInactivity: 0,
      unassignedOpen: 0,
      firstResponseMedianMinutes: null,
      resolutionMedianMinutes: null,
    });
    expect(summary.byClient).toEqual([]);
    expect(summary.byAssignee).toEqual([]);
  });

  describe('esperando-cliente (TKWAIT)', () => {
    const SLA = {
      responseDeadline: at('2026-11-14T14:00:00.000Z'),
      resolutionDeadline: at('2026-11-15T12:00:00.000Z'),
    };

    it('[TKWAIT-R11] tickets closed for client inactivity are excluded from the SLA counts (with SLA, on time, breached) and reported in a separate closedByInactivity count', () => {
      const tickets = [
        // Dos cierres por inactividad, uno vencido: quedan afuera del SLA.
        ticket({ ...SLA, status: 'CLOSED', closeReason: 'CLIENT_INACTIVITY', slaResolutionBreached: true, task: assigned(ANA) }),
        ticket({ ...SLA, status: 'CLOSED', closeReason: 'CLIENT_INACTIVITY' }),
        // Siguen contando: un abierto vencido, un resuelto en plazo y una cancelación por duplicado.
        ticket({ ...SLA, status: 'OPEN', slaResponseBreached: true, task: assigned(ANA) }),
        ticket({ ...SLA, status: 'RESOLVED', task: assigned(ANA) }),
        ticket({ ...SLA, status: 'CLOSED', closeReason: 'DUPLICATE' }),
        // Reabierto a mano (CLOSED → OPEN): conserva el closeReason viejo, pero ya no está cerrado.
        ticket({ ...SLA, status: 'OPEN', closeReason: 'CLIENT_INACTIVITY' }),
      ];

      const summary = summarizeTickets(tickets, RANGE, 0, 0);

      expect(summary.totals).toMatchObject({
        created: 6,
        withSla: 4,
        breached: 1,
        breachedOpen: 1,
        onTime: 3,
        closedByInactivity: 2,
      });
      expect(summary.byStatus.CLOSED).toBe(3);
      // Todos entraron el 14/11: el vencido por inactividad tampoco suma en el día.
      expect(summary.byDay[0]).toEqual({ day: '2026-11-14', created: 6, resolved: 1, breached: 1, resolvedNotBreached: 1 });
      // Ana: sin el cierre por inactividad, 1 en plazo de 2 con SLA (con él serían 1 de 3).
      expect(summary.byAssignee[0]).toMatchObject({ userId: 'u-ana', count: 3, onTimePct: 50 });
    });

    it('[TKWAIT-R12] tickets in WAITING_CLIENT count under byStatus.WAITING_CLIENT and as open tickets for breachedOpen', () => {
      const tickets = [
        ticket({ ...SLA, status: 'WAITING_CLIENT', slaResponseBreached: true }),
        ticket({ ...SLA, status: 'WAITING_CLIENT' }),
        ticket({ status: 'OPEN' }),
      ];

      const summary = summarizeTickets(tickets, RANGE, 0, 0);

      expect(summary.byStatus).toEqual({
        OPEN: 1,
        IN_PROGRESS: 0,
        IN_REVIEW: 0,
        RESOLVED: 0,
        CLOSED: 0,
        WAITING_CLIENT: 2,
      });
      expect(summary.totals).toMatchObject({ withSla: 2, breached: 1, breachedOpen: 1, onTime: 1 });
    });

    // Kind: preserve. Pasa igual en la base (sin closeReason en el resumen) que con T8.
    it('[TKWAIT-R20] tickets cancelled with any other close reason are counted as today', () => {
      const reasons = ['RESOLVED_BY_SUPPORT', 'RESOLVED_BY_CLIENT', 'DUPLICATE', 'SPAM', 'OTHER', null] as const;
      const tickets = reasons.map((closeReason, i) =>
        ticket({ ...SLA, status: 'CLOSED', closeReason, slaResolutionBreached: i % 2 === 0, task: assigned(BETO) }),
      );

      const summary = summarizeTickets(tickets, RANGE, 0, 0);

      expect(summary.totals).toMatchObject({ created: 6, withSla: 6, breached: 3, breachedOpen: 0, onTime: 3 });
      expect(summary.byStatus.CLOSED).toBe(6);
      expect(summary.byDay[0]).toEqual({ day: '2026-11-14', created: 6, resolved: 0, breached: 3, resolvedNotBreached: 0 });
      expect(summary.byAssignee).toEqual([
        { userId: 'u-beto', name: 'Beto', image: null, count: 6, firstResponseMedianMinutes: null, onTimePct: 50 },
      ]);
    });
  });
});
