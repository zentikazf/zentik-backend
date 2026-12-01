import type { LoggerService } from '@nestjs/common';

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
