import { generateTicketNumber } from './ticket.service';

/**
 * #77 R2 / R9.1.2 / R10.3 — el número de ticket usa el día de Paraguay y sigue al más alto ya emitido.
 *
 * `generateTicketNumber` lo comparten las dos altas, la del admin (`ticket.service.ts`) y la del portal
 * (`portal.service.ts`). Jest corre con TZ=UTC, como Railway: desde las 21:00 de Paraguay el día del servidor ya
 * es el siguiente. Prisma no participa: el `tx` es un doble que responde sobre una tabla en memoria.
 */
describe('generateTicketNumber — día de Paraguay (#77 R2, R10.3)', () => {
  const ORG_ID = 'org-1';

  interface IssuedTicket {
    organizationId: string;
    ticketNumber: string;
  }

  /**
   * Doble de `tx.ticket` sobre `issued`, como Postgres: filtra por organización y prefijo, ordena según
   * `orderBy.ticketNumber` (orden de texto) y devuelve la primera fila. Sin `orderBy`, la primera de la tabla.
   */
  function txWith(issued: IssuedTicket[]) {
    return {
      ticket: {
        findFirst: jest.fn(
          async (args: {
            where: { organizationId: string; ticketNumber: { startsWith: string } };
            orderBy?: { ticketNumber?: 'asc' | 'desc' };
          }) => {
            const { organizationId, ticketNumber } = args.where;
            const direction = args.orderBy?.ticketNumber;
            const rows = issued.filter(
              (t) => t.organizationId === organizationId && t.ticketNumber.startsWith(ticketNumber.startsWith),
            );
            if (direction) {
              rows.sort((a, b) => (direction === 'asc' ? 1 : -1) * a.ticketNumber.localeCompare(b.ticketNumber));
            }
            return rows[0] ? { ticketNumber: rows[0].ticketNumber } : null;
          },
        ),
      },
    };
  }

  /** `count` tickets de `organizationId` con el prefijo `prefix`: -001, -002… */
  function issue(prefix: string, count: number, organizationId = ORG_ID): IssuedTicket[] {
    return Array.from({ length: count }, (_, i) => ({
      organizationId,
      ticketNumber: `${prefix}-${String(i + 1).padStart(3, '0')}`,
    }));
  }

  afterEach(() => {
    jest.useRealTimers();
  });

  it('R2.1 — un ticket del 15/07 a las 22:30 de Paraguay sale 20260715-… y sigue a los del 15 de esa organización', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-16T01:30:00Z'));
    const tx = txWith([
      ...issue('20260715', 4),
      ...issue('20260715', 9, 'org-2'), // otra organización: no cuenta
    ]);

    await expect(generateTicketNumber(tx, ORG_ID)).resolves.toBe('20260715-005');
  });

  it('R2.1 — a las 00:30 del 16/07 de Paraguay ya es el 16, y la secuencia empieza de nuevo', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-07-16T03:30:00Z'));
    const tx = txWith(issue('20260715', 4));

    await expect(generateTicketNumber(tx, ORG_ID)).resolves.toBe('20260716-001');
  });

  it('R10.3 — la noche del deploy: con 12 tickets ya emitidos con el prefijo de hoy, el siguiente sale -013', async () => {
    // El código viejo numeró con el día UTC los tickets del 15 de 21:00 a 24:00 de Paraguay (00:00Z–03:00Z del
    // 16): -001 a -012 con el prefijo del 16. Hoy, 16 de Paraguay a las 10:00, ninguno se creó en el día de
    // Paraguay, pero el número sigue al más alto con el prefijo.
    jest.useFakeTimers().setSystemTime(new Date('2026-07-16T13:00:00Z'));
    const tx = txWith(issue('20260716', 12));

    await expect(generateTicketNumber(tx, ORG_ID)).resolves.toBe('20260716-013');
  });
});
