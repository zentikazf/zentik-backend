import type { LoggerService } from '@nestjs/common';
import { tzOffsetMinutes } from '../../modules/sla/sla.util';

// ─── Hora de Paraguay (#76; #77 lo extiende al resto del sistema) ─────────────────────────────────
//
// El negocio trabaja en hora de Paraguay y el servidor corre en UTC (Railway). Todo corte por día pasa por
// acá con `America/Asuncion` explícito, la misma zona que usan facturación y el SLA.
//
// La zona sale de la tzdata que trae Node (Intl), no de un `-03:00` fijo: Paraguay tuvo horario de verano
// hasta 2024, y las fechas viejas tienen que caer en su hora real. Por eso el chequeo de arranque de abajo.

export const BUSINESS_TZ = 'America/Asuncion';

// Se arma con `formatToParts` y no con `format()`: el orden y los separadores del texto dependen del
// locale y de la versión de ICU. Se crea una vez: construirlo por cada ticket cuesta diez veces más.
const DAY_KEY_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Instante → 'YYYY-MM-DD' del día calendario de Paraguay en el que cae. */
export function businessDayKey(instant: Date): string {
  const p: Record<string, string> = {};
  for (const { type, value } of DAY_KEY_FORMAT.formatToParts(instant)) p[type] = value;
  return `${p.year}-${p.month}-${p.day}`;
}

// `hourCycle: 'h23'` evita el "24" que algunos motores dan a la medianoche.
const DATE_TIME_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** #77 R4.1 — instante → 'YYYY-MM-DD HH:mm' en hora de Paraguay. */
export function businessDateTime(instant: Date): string {
  const p: Record<string, string> = {};
  for (const { type, value } of DATE_TIME_FORMAT.formatToParts(instant)) p[type] = value;
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

// ─── #77: días, meses y rangos ────────────────────────────────────────────────────────────────────
//
// Hay dos tipos de fecha, y no se comparan igual (R0.3, D2):
//  - instantes (`createdAt`, `resolvedAt`, reuniones, `updatedAt`…): un día de Paraguay va de sus 00:00 a las
//    00:00 del día siguiente;
//  - fechas sin hora (`workedOn`, `Holiday.date`, `Task.dueDate`): se guardan como medianoche UTC de la fecha y
//    se comparan por la fecha misma, sin convertir.
//
// Un parámetro 'YYYY-MM-DD' es un día de Paraguay con el fin incluido. Un ISO completo se toma como antes
// (R1.2): tal cual en los instantes, y por su fecha UTC en las fechas sin hora.

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Fecha UTC 'YYYY-MM-DD' de un instante: la de una fecha sin hora, que se guarda a medianoche UTC. */
function utcDayKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** R1.3 — hoy en Paraguay, 'YYYY-MM-DD'. */
export function businessTodayKey(now: Date = new Date()): string {
  return businessDayKey(now);
}

/** R1.3 — mes de Paraguay en el que cae el instante, 'YYYY-MM'. */
export function businessMonthKey(instant: Date): string {
  return businessDayKey(instant).slice(0, 7);
}

/** 'YYYY-MM-DD' → medianoche UTC de esa fecha: así se guarda y se compara una fecha sin hora. */
export function dateOnly(dayKey: string): Date {
  return new Date(`${dayKey}T00:00:00.000Z`);
}

/** Suma (o resta) días de calendario a una fecha 'YYYY-MM-DD'. */
export function addDays(dayKey: string, days: number): string {
  return utcDayKey(dateOnly(dayKey).getTime() + days * DAY_MS);
}

/** Último día 'YYYY-MM-DD' del mes 'YYYY-MM'. */
export function lastDayOfMonth(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number);
  return utcDayKey(Date.UTC(year, month, 0)); // el día 0 del mes siguiente
}

/** R1.2 — ¿el pedido trae algún ISO completo (con hora) en vez de días 'YYYY-MM-DD'? */
export function hasIsoParam(...params: Array<string | undefined>): boolean {
  return params.some((param) => !!param && !DAY_KEY.test(param));
}

/** R1.2 — día de un parámetro para una fecha sin hora: 'YYYY-MM-DD' tal cual; un ISO completo, su fecha UTC. */
export function toDayKey(param: string): string {
  return DAY_KEY.test(param) ? param : utcDayKey(Date.parse(param));
}

/**
 * R1.1 — instante en que empieza el día `dayKey` en Paraguay. Lee la medianoche como UTC y le resta el desfase
 * de Paraguay, con el patrón de `asuncionInstant` (facturación). El día en que terminaba el horario de verano
 * (hasta 2024) esa cuenta cae una hora antes, todavía en el día anterior: ese día empieza una hora después.
 */
export function businessDayStart(dayKey: string): Date {
  const wall = dateOnly(dayKey).getTime();
  const start = wall - tzOffsetMinutes(new Date(wall), BUSINESS_TZ) * 60000;
  return businessDayKey(new Date(start)) === dayKey ? new Date(start) : new Date(start + HOUR_MS);
}

/**
 * R1.1 / D2 — los días `fromKey`…`toKey` de Paraguay como instantes: desde las 00:00 del primero hasta el último
 * milisegundo antes de las 00:00 del día siguiente al último. Las columnas son TIMESTAMP(3) (milisegundos), así
 * que `lte` ese milisegundo es el mismo rango que `lt` el día siguiente, y sirve en los `gte`/`lte` y en el SQL
 * que ya existen (el mismo patrón que `parsePeriod` en facturación).
 */
export function businessDayRange(fromKey: string, toKey: string): { gte: Date; lte: Date } {
  return {
    gte: businessDayStart(fromKey),
    lte: new Date(businessDayStart(addDays(toKey, 1)).getTime() - 1),
  };
}

/** R1.1 — el mes 'YYYY-MM' de Paraguay como instantes (ver `businessDayRange`). */
export function businessMonthRange(monthKey: string): { gte: Date; lte: Date } {
  const [year, month] = monthKey.split('-').map(Number);
  return businessDayRange(utcDayKey(Date.UTC(year, month - 1, 1)), lastDayOfMonth(monthKey));
}

/** R1 — inicio de un rango de instantes pedido por parámetro: 'YYYY-MM-DD' es un día de Paraguay; un ISO, tal cual. */
export function rangeStart(param: string): Date {
  return DAY_KEY.test(param) ? businessDayStart(param) : new Date(param);
}

/** R1 — fin incluido de un rango de instantes pedido por parámetro: 'YYYY-MM-DD' llega al final de ese día de Paraguay; un ISO, tal cual. */
export function rangeEnd(param: string): Date {
  return DAY_KEY.test(param) ? businessDayRange(param, param).lte : new Date(param);
}

const WALL_TIME = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/;

/**
 * OSDN-R5 — fecha y hora sin zona ('YYYY-MM-DD HH:mm[:ss[.fff]]', como las da OSD) leída como hora de Paraguay. Un texto
 * con zona explícita (ISO con `Z` u offset) se toma tal cual. Devuelve null si no se puede leer.
 */
export function businessWallTime(text: string | undefined): Date | null {
  if (!text) return null;
  const m = WALL_TIME.exec(text.trim());
  if (!m) {
    const instant = /(?:Z|[+-]\d{2}:?\d{2})$/.test(text.trim()) ? Date.parse(text) : NaN;
    return Number.isNaN(instant) ? null : new Date(instant);
  }
  const [year, month, day, hour, minute, second] = m.slice(1).map((v) => Number(v ?? 0));
  const wall = Date.UTC(year, month - 1, day, hour, minute, second);
  // Date.UTC corre los fuera de rango al mes siguiente (30/02 → 02/03): eso no es una fecha válida.
  if (utcDayKey(wall) !== m.slice(1, 4).join('-')) return null;
  // Dos pasadas: el desfase se mide en el instante real, no en la hora leída como UTC; cerca de un cambio de
  // horario (hasta 2024) la primera cuenta cae del otro lado del cambio.
  const guess = wall - tzOffsetMinutes(new Date(wall), BUSINESS_TZ) * 60000;
  return new Date(wall - tzOffsetMinutes(new Date(guess), BUSINESS_TZ) * 60000);
}

/** R1.1 — fechas sin hora de `fromKey` a `toKey`, por calendario y sin convertir (R0.3). */
export function dateOnlyRange(fromKey: string, toKey: string): { gte: Date; lte: Date } {
  return { gte: dateOnly(fromKey), lte: dateOnly(toKey) };
}

/**
 * Medianoche del 16/07/2026 en Paraguay con UTC−3: las 03:00Z. Julio es invierno: con una tzdata anterior
 * a 2024b, Paraguay vuelve a UTC−4 y esa medianoche cae a las 04:00Z.
 */
const JULY_MIDNIGHT = new Date('2026-07-16T03:00:00.000Z');

/**
 * Chequeo de arranque (#76 R6.3): deja en el log que la tzdata de Node da UTC−3 para Paraguay en julio,
 * con la versión de tzdata como prueba. Si no da, avisa con un `error` y NO corta el arranque: un deploy
 * caído sería peor que el aviso.
 */
export function assertBusinessTimezone(logger: Pick<LoggerService, 'log' | 'error'>): void {
  const tzdata = process.versions.tz ?? 'desconocida';
  const isUtcMinus3 =
    businessDayKey(new Date(JULY_MIDNIGHT.getTime() - 1)) === '2026-07-15' &&
    businessDayKey(JULY_MIDNIGHT) === '2026-07-16';

  if (isUtcMinus3) {
    logger.log(`Huso horario OK: ${BUSINESS_TZ} = UTC-3 (tzdata ${tzdata})`);
  } else {
    logger.error(
      `Huso horario MAL: ${BUSINESS_TZ} no da UTC-3 en julio (tzdata ${tzdata}). ` +
        'Los días de reportes, facturación y SLA quedan corridos una hora: hay que actualizar la imagen de Node.',
    );
  }
}
