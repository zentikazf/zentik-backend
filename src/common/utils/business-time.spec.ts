import {
  addDays,
  assertBusinessTimezone,
  businessDayKey,
  businessDayRange,
  businessDayStart,
  businessMonthKey,
  businessMonthRange,
  businessTodayKey,
  businessWallTime,
  dateOnly,
  dateOnlyRange,
  lastDayOfMonth,
  rangeEnd,
  rangeStart,
  toDayKey,
} from './business-time';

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

/**
 * #77 R1 / R9.1.1 — días, meses y rangos de Paraguay para el resto del sistema.
 *
 * Dos tipos de fecha (R0.3): los instantes se cortan en las 00:00 de Paraguay (03:00Z), y las fechas sin hora
 * (medianoche UTC de la fecha) se comparan por la fecha misma. Bordes de 21:00–24:00 y 00:00–03:00 de Paraguay,
 * en julio (invierno: con una tzdata vieja serían UTC−4).
 */
describe('business-time — días, meses y rangos de Paraguay (#77 R1)', () => {
  const at = (iso: string) => new Date(iso);
  const within = (instant: Date, range: { gte: Date; lte: Date }) =>
    instant.getTime() >= range.gte.getTime() && instant.getTime() <= range.lte.getTime();

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('"hoy" y el mes', () => {
    it('R1.3 — a las 22:30 del 15/07 en Paraguay (01:30Z del 16) hoy es el 15; a las 00:30 del 16, el 16', () => {
      expect(businessTodayKey(at('2026-07-16T01:30:00Z'))).toBe('2026-07-15');
      expect(businessTodayKey(at('2026-07-16T03:30:00Z'))).toBe('2026-07-16');
    });

    it('R1.3 — sin argumento usa el reloj, en hora de Paraguay y no la del servidor (UTC)', () => {
      jest.useFakeTimers().setSystemTime(at('2026-07-16T01:30:00Z'));
      expect(businessTodayKey()).toBe('2026-07-15');
    });

    it('R1.3 — el 31/07 a las 22:30 de Paraguay todavía es julio; a las 00:30 del 01/08, agosto', () => {
      expect(businessMonthKey(at('2026-08-01T01:30:00Z'))).toBe('2026-07');
      expect(businessMonthKey(at('2026-08-01T03:30:00Z'))).toBe('2026-08');
    });
  });

  describe('instantes: rango de días de Paraguay con el fin incluido (R1.1, D2)', () => {
    it('un día va de sus 00:00 (03:00Z) hasta antes de las 00:00 del día siguiente', () => {
      expect(businessDayRange('2026-07-15', '2026-07-15')).toEqual({
        gte: at('2026-07-15T03:00:00.000Z'),
        lte: at('2026-07-16T02:59:59.999Z'),
      });
    });

    it('del 01/07 al 31/07: entran las 00:30 del 1 y las 22:30 del 31; quedan afuera las 23:30 del 30/06 y las 00:30 del 01/08', () => {
      const july = businessDayRange('2026-07-01', '2026-07-31');

      expect(within(at('2026-07-01T03:30:00Z'), july)).toBe(true); // 01/07 00:30
      expect(within(at('2026-08-01T01:30:00Z'), july)).toBe(true); // 31/07 22:30
      expect(within(at('2026-07-01T02:30:00Z'), july)).toBe(false); // 30/06 23:30
      expect(within(at('2026-08-01T03:30:00Z'), july)).toBe(false); // 01/08 00:30
    });

    it('el mes de Paraguay es el rango de sus días; diciembre termina el 31 a la noche', () => {
      expect(businessMonthRange('2026-07')).toEqual(businessDayRange('2026-07-01', '2026-07-31'));
      expect(businessMonthRange('2026-12')).toEqual({
        gte: at('2026-12-01T03:00:00.000Z'),
        lte: at('2027-01-01T02:59:59.999Z'),
      });
    });

    it('los días viejos usan la tzdata: el fin y el inicio del horario de verano y el invierno de 2023 empiezan a las 04:00Z', () => {
      expect(businessDayStart('2023-03-26')).toEqual(at('2023-03-26T04:00:00.000Z')); // la hora 23–24 se repitió
      expect(businessDayStart('2023-10-01')).toEqual(at('2023-10-01T04:00:00.000Z')); // no hubo 00:00
      expect(businessDayStart('2023-07-15')).toEqual(at('2023-07-15T04:00:00.000Z')); // UTC−4
      expect(businessDayStart('2026-07-15')).toEqual(at('2026-07-15T03:00:00.000Z')); // UTC−3 desde 2024
    });
  });

  describe('parámetros de un pedido: YYYY-MM-DD frente a ISO (R1.1, R1.2)', () => {
    it("R1.1 — 'YYYY-MM-DD' es un día de Paraguay: el fin incluye el día entero, también sus 22:30", () => {
      expect(rangeStart('2026-07-15')).toEqual(at('2026-07-15T03:00:00.000Z'));
      expect(rangeEnd('2026-07-15')).toEqual(at('2026-07-16T02:59:59.999Z'));
      expect(rangeEnd('2026-07-15').getTime()).toBeGreaterThan(at('2026-07-16T01:30:00Z').getTime());
    });

    it('R1.2 — un ISO completo se toma tal cual, como antes', () => {
      expect(rangeStart('2026-07-15T00:00:00.000Z')).toEqual(new Date('2026-07-15T00:00:00.000Z'));
      expect(rangeEnd('2026-07-31T23:59:59.000Z')).toEqual(new Date('2026-07-31T23:59:59.000Z'));
      expect(rangeStart('2026-07-01T03:00:00.000Z')).toEqual(new Date('2026-07-01T03:00:00.000Z'));
    });

    it('R1.2 — para una fecha sin hora, un ISO completo cuenta por su fecha UTC', () => {
      expect(toDayKey('2026-07-15')).toBe('2026-07-15');
      expect(toDayKey('2026-07-16T01:30:00.000Z')).toBe('2026-07-16');
      expect(toDayKey('2026-07-15T22:30:00-03:00')).toBe('2026-07-16');
    });
  });

  describe('fechas sin hora: por la fecha misma, sin convertir (R0.3, R1.1)', () => {
    it('una fecha es la medianoche UTC de ese día, como la guardan workedOn, Holiday.date y dueDate', () => {
      expect(dateOnly('2026-07-15')).toEqual(at('2026-07-15T00:00:00.000Z'));
    });

    it('del 01/07 al 31/07 por calendario: entran el 1 y el 31', () => {
      expect(dateOnlyRange('2026-07-01', '2026-07-31')).toEqual({
        gte: at('2026-07-01T00:00:00.000Z'),
        lte: at('2026-07-31T00:00:00.000Z'),
      });
    });

    it('cuenta días de calendario y fines de mes', () => {
      expect(addDays('2026-07-31', 1)).toBe('2026-08-01');
      expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
      expect(lastDayOfMonth('2026-07')).toBe('2026-07-31');
      expect(lastDayOfMonth('2026-02')).toBe('2026-02-28');
      expect(lastDayOfMonth('2028-02')).toBe('2028-02-29');
    });
  });
});

describe('business-time — fecha y hora de OSD leída en hora de Paraguay (osd-notas-entrantes, OSDN-R5)', () => {
  it('[OSDN-R5] sin zona, es hora de Paraguay: 10:30 de diciembre (UTC−3) son las 13:30Z', () => {
    expect(businessWallTime('2026-12-16 10:30:00')).toEqual(new Date('2026-12-16T13:30:00.000Z'));
    expect(businessWallTime('2026-12-16T10:30')).toEqual(new Date('2026-12-16T13:30:00.000Z'));
  });

  it('[OSDN-R5] acepta segundos fraccionarios sin zona', () => {
    expect(businessWallTime('2026-12-16 10:30:00.123456')).toEqual(new Date('2026-12-16T13:30:00.000Z'));
  });

  it('[OSDN-R5] con zona explícita la respeta, con o sin microsegundos', () => {
    expect(businessWallTime('2026-12-16T13:30:00.000000Z')).toEqual(new Date('2026-12-16T13:30:00.000Z'));
    expect(businessWallTime('2026-12-16T10:30:00-03:00')).toEqual(new Date('2026-12-16T13:30:00.000Z'));
  });

  it('[OSDN-R8] una fecha vieja usa la hora que regía entonces: invierno de 2023 era UTC−4', () => {
    expect(businessWallTime('2023-07-15 10:00:00')).toEqual(new Date('2023-07-15T14:00:00.000Z'));
  });

  it('[OSDN-R8] justo después del último cambio de horario (24/03/2024, vuelta a UTC−4) no se corre una hora', () => {
    expect(businessWallTime('2024-03-24 02:00:00')).toEqual(new Date('2024-03-24T06:00:00.000Z'));
  });

  it('devuelve null si no la puede leer, en vez de inventar una fecha', () => {
    expect(businessWallTime(undefined)).toBeNull();
    expect(businessWallTime('')).toBeNull();
    expect(businessWallTime('ayer a la tarde')).toBeNull();
    expect(businessWallTime('2026-13-01 10:00:00')).toBeNull();
    expect(businessWallTime('2026-02-30 10:00:00')).toBeNull();
  });
});
