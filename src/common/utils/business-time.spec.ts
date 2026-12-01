import { assertBusinessTimezone, businessDayKey } from './business-time';

/**
 * #76 R6 — un solo horario del negocio, sin riesgo de tzdata.
 *
 * Jest corre con TZ=UTC (`jest.config.ts`), como Railway: un `businessDayKey` que leyera la hora del
 * proceso daría el día UTC y estos tests fallarían.
 *
 * Las fechas son de JULIO a propósito: es invierno, y con una tzdata anterior a 2024b Paraguay vuelve a
 * UTC−4. Con esa tzdata, el 16/07 a las 03:30Z sería todavía el 15/07 (R6.2).
 */
describe('business-time (#76 R6)', () => {
  const HOUR_MS = 60 * 60 * 1000;

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('businessDayKey', () => {
    it('R6.2 — 2026-07-16T02:30Z es el 15/07 en Asunción (23:30)', () => {
      expect(businessDayKey(new Date('2026-07-16T02:30:00Z'))).toBe('2026-07-15');
    });

    it('R6.2 — 2026-07-16T03:30Z es el 16/07 en Asunción (00:30)', () => {
      expect(businessDayKey(new Date('2026-07-16T03:30:00Z'))).toBe('2026-07-16');
    });
  });

  describe('assertBusinessTimezone — chequeo de arranque', () => {
    const tzdata = process.versions.tz ?? 'desconocida';

    function loggerMock() {
      return { log: jest.fn(), error: jest.fn() };
    }

    it('R6.3 — si Paraguay da UTC−3 en julio, lo deja en el log con la versión de tzdata', () => {
      const logger = loggerMock();

      assertBusinessTimezone(logger);

      expect(logger.log).toHaveBeenCalledWith(
        `Huso horario OK: America/Asuncion = UTC-3 (tzdata ${tzdata})`,
      );
      expect(logger.error).not.toHaveBeenCalled();
    });

    it('R6.3 — con una tzdata vieja (Paraguay en UTC−4 en julio) deja un error con la versión y no corta el arranque', () => {
      // Simula la tzdata vieja: cada formato de Intl ve el instante una hora antes, o sea Asunción en UTC−4.
      const formatToParts = Intl.DateTimeFormat.prototype.formatToParts;
      jest
        .spyOn(Intl.DateTimeFormat.prototype, 'formatToParts')
        .mockImplementation(function (this: Intl.DateTimeFormat, date?: Date | number) {
          return formatToParts.call(this, Number(date) - HOUR_MS);
        });
      const logger = loggerMock();

      expect(() => assertBusinessTimezone(logger)).not.toThrow();

      expect(logger.error).toHaveBeenCalledWith(expect.stringContaining(`tzdata ${tzdata}`));
      expect(logger.log).not.toHaveBeenCalled();
    });
  });
});
