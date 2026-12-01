import { generateTicketNumber } from './ticket.service';

/**
 * #77 R2 / R9.1.2 — el número de ticket usa el día de Paraguay.
 *
 * `generateTicketNumber` lo comparten las dos altas, la del admin (`ticket.service.ts`) y la del portal
 * (`portal.service.ts`). Jest corre con TZ=UTC, como Railway: desde las 21:00 de Paraguay el día del servidor ya
 * es el siguiente. Prisma no participa: el `tx` es un doble con `count` y `findFirst`.
 */
describe('generateTicketNumber — día de Paraguay (#77 R2)', () => {
  const ORG_ID = 'org-1';

  /** `count` devuelve los tickets del día; `findFirst` encuentra los números de `taken`. */
  function txWith(countToday: number, taken: string[] = []) {
    return {
      ticket: {
        count: jest.fn().mockResolvedValue(countToday),
        findFirst: jest.fn(async (args: { where: { ticketNumber: string } }) =>
          taken.includes(args.where.ticketNumber) ? { id: `id-${args.where.ticketNumber}` } : null,
        ),
      },
    };
  }

  afterEach(() => {
    jest.useRealTimers();
  });

  it('R2.1 — un ticket del 15/07 a las 22:30 de Paraguay sale 20260715-… y cuenta los tickets del 15 de Paraguay', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-16T01:30:00Z'));
    const tx = txWith(4);

    await expect(generateTicketNumber(tx, ORG_ID)).resolves.toBe('20260715-005');
    expect(tx.ticket.count).toHaveBeenCalledWith({
      where: {
        organizationId: ORG_ID,
        createdAt: { gte: new Date('2026-07-15T03:00:00.000Z'), lte: new Date('2026-07-16T02:59:59.999Z') },
      },
    });
  });

  it('R2.1 — a las 00:30 del 16/07 de Paraguay ya es el 16, y la secuencia cuenta desde esas 00:00', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-16T03:30:00Z'));
    const tx = txWith(0);

    await expect(generateTicketNumber(tx, ORG_ID)).resolves.toBe('20260716-001');
    expect(tx.ticket.count).toHaveBeenCalledWith({
      where: {
        organizationId: ORG_ID,
        createdAt: { gte: new Date('2026-07-16T03:00:00.000Z'), lte: new Date('2026-07-17T02:59:59.999Z') },
      },
    });
  });

  it('R2.2 / R2.3 — la noche del cambio no falla: si el código viejo ya emitió el número, toma el siguiente libre', async () => {
    // El código viejo numeró con el día UTC dos tickets de las 22:00 y las 23:00 del 14 (Paraguay): 20260715-001
    // y -002. Hoy, 15 de Paraguay, ya hay dos (-003 y -004). El conteo del 15 da 2, así que el primer candidato
    // (-003) está tomado: el sondeo que ya existe sigue hasta el primero libre.
    jest.useFakeTimers().setSystemTime(new Date('2026-07-15T15:00:00Z'));
    const tx = txWith(2, ['20260715-001', '20260715-002', '20260715-003', '20260715-004']);

    await expect(generateTicketNumber(tx, ORG_ID)).resolves.toBe('20260715-005');
    expect(tx.ticket.findFirst.mock.calls.map(([args]) => args.where.ticketNumber)).toEqual([
      '20260715-003',
      '20260715-004',
      '20260715-005',
    ]);
  });
});
