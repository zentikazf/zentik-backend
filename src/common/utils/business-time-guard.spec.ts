import { readdirSync, readFileSync } from 'fs';
import { join, relative, sep } from 'path';

/**
 * #77 R7 — que no vuelva a pasar: ningún código de `src/` arma fechas de calendario con la hora del servidor.
 *
 * El servidor corre en UTC (Railway) y el negocio en hora de Paraguay: un día, un mes o un "hoy" armado con el
 * reloj del proceso queda corrido 3 horas. Todo cálculo de calendario pasa por `business-time.ts` (R1.3). Es
 * cerrado por defecto (D10): si algo necesita uno de estos patrones a propósito, va a EXCEPTIONS con su motivo.
 *
 * Los tests no entran: no corren en el servidor.
 */

const SRC = join(__dirname, '..', '..');

/** R7.1 — getters y setters de la hora local, y la fecha UTC sacada de un instante. */
const LINE_PATTERNS: ReadonlyArray<{ name: string; regex: RegExp }> = [
  {
    name: 'getter o setter local',
    regex: /\.(getDate|getDay|getMonth|getFullYear|getHours)\(\)|\.(setHours|setDate|setMonth)\(/,
  },
  { name: 'toISOString().slice(0, 10)', regex: /toISOString\(\)\.slice\(\s*0\s*,\s*10\s*\)/ },
  // #77 R10.4 (O4): el mes UTC de un instante, el bug que H3 y H4 arreglaron en el front.
  { name: 'toISOString().slice(0, 7)', regex: /toISOString\(\)\.slice\(\s*0\s*,\s*7\s*\)/ },
  { name: ".split('T')[0]", regex: /\.split\(\s*['"`]T['"`]\s*\)\[0\]/ },
];
const MULTI_ARG_NEW_DATE = 'new Date( con varios argumentos';

/**
 * Usos a propósito. Sin `snippet` vale para el archivo entero; con `snippet`, solo para las líneas que lo
 * contienen. Cada excepción tiene que seguir haciendo falta (último test).
 */
const EXCEPTIONS: ReadonlyArray<{ file: string; snippet?: string; reason: string }> = [
  {
    file: 'modules/sla/sla.util.ts',
    reason:
      'R0.2: los vencimientos del SLA se calculan con el truco convert-in/convert-out, que lee y mueve la hora ' +
      'con getHours()/setDate() sobre un proceso en UTC a propósito.',
  },
  {
    file: 'common/utils/business-time.ts',
    snippet: 'new Date(ms).toISOString().slice(0, 10)',
    reason:
      'utcDayKey: la fecha de una fecha sin hora, que se guarda a medianoche UTC. De ahí salen addDays, toDayKey ' +
      'y lastDayOfMonth.',
  },
  {
    file: 'modules/report/report.service.ts',
    snippet: 'new Date(fromUtc + i * DAY_MS).toISOString().slice(0, 10)',
    reason: '#76: los días del reporte de tickets por día son fechas sin hora, contadas desde la medianoche UTC.',
  },
  {
    file: 'modules/report/report.service.ts',
    snippet: 'new Date(utc).toISOString().slice(0, 10) !== value',
    reason: '#76: valida que la fecha pedida exista (Date.UTC corre los desbordes) sobre su medianoche UTC.',
  },
  {
    file: 'modules/auth/auth.service.ts',
    snippet: 'expiresAt.setHours(expiresAt.getHours() + RESET_TOKEN_EXPIRY_HOURS)',
    reason:
      'Suma horas a un instante (el vencimiento del token para cambiar la contraseña). No arma un día ni un mes, ' +
      'y con el proceso en UTC la suma es exacta.',
  },
];

interface Offense {
  file: string;
  line: number;
  pattern: string;
  text: string;
}

function isComment(text: string): boolean {
  return /^\s*(\/\/|\/\*|\*)/.test(text);
}

/** Número de línea (desde 1) de la posición `index`. */
function lineAt(source: string, index: number): number {
  return source.slice(0, index).split('\n').length;
}

/**
 * R7.1 — `new Date(` con más de un argumento: arma la fecha con la hora local del proceso. Recorre los
 * argumentos contando paréntesis, para no confundir `new Date(Date.UTC(a, b))` (un argumento) con
 * `new Date(a, b)`, también cuando la llamada ocupa varias líneas.
 */
function multiArgNewDateIndexes(source: string): number[] {
  const found: number[] = [];
  const opener = /new Date\(/g;
  for (let match = opener.exec(source); match; match = opener.exec(source)) {
    let depth = 1;
    let quote: string | null = null;
    for (let i = match.index + match[0].length; i < source.length && depth > 0; i++) {
      const c = source[i];
      if (quote) {
        if (c === '\\') i++;
        else if (c === quote) quote = null;
      } else if (c === "'" || c === '"' || c === '`') quote = c;
      else if (c === '(' || c === '[' || c === '{') depth++;
      else if (c === ')' || c === ']' || c === '}') depth--;
      else if (c === ',' && depth === 1) {
        found.push(match.index);
        break;
      }
    }
  }
  return found;
}

/** Las ofensas de un archivo fuente, sin las líneas de comentario. */
function scan(file: string, source: string): Offense[] {
  const lines = source.split(/\r?\n/);
  const offenses: Offense[] = [];
  lines.forEach((text, i) => {
    if (isComment(text)) return;
    for (const { name, regex } of LINE_PATTERNS) {
      if (regex.test(text)) offenses.push({ file, line: i + 1, pattern: name, text: text.trim() });
    }
  });
  for (const index of multiArgNewDateIndexes(source)) {
    const line = lineAt(source, index);
    const text = lines[line - 1];
    if (!isComment(text)) offenses.push({ file, line, pattern: MULTI_ARG_NEW_DATE, text: text.trim() });
  }
  return offenses;
}

/** Archivos .ts de producción bajo `dir`, con la ruta relativa a `src/` y separador '/'. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    const isSource = entry.name.endsWith('.ts') && !/\.(spec|e2e-spec|d)\.ts$/.test(entry.name);
    return isSource ? [relative(SRC, path).split(sep).join('/')] : [];
  });
}

function isExcused(offense: Offense): boolean {
  return EXCEPTIONS.some(
    (e) => e.file === offense.file && (e.snippet === undefined || offense.text.includes(e.snippet)),
  );
}

describe('fechas de calendario sin la hora del servidor (#77 R7)', () => {
  const offenses = sourceFiles(SRC).flatMap((file) => scan(file, readFileSync(join(SRC, file), 'utf8')));

  it('R7.1 — el detector encuentra cada patrón y deja pasar las formas correctas', () => {
    const sample = [
      'const a = new Date(2026, 6, 1);',
      'const b = now.getMonth() + 1;',
      'const c = d.getFullYear();',
      'cursor.setDate(cursor.getUTCDate() + 1);',
      'const e = x.toISOString().slice(0, 10);',
      "const f = x.toISOString().split('T')[0];",
      'const h = x.toISOString().slice(0, 7);',
      'const g = new Date(',
      '  year,',
      '  month,',
      ');',
      '// now.getMonth() en un comentario no cuenta',
      'const ok1 = new Date(Date.UTC(2026, 6, 1));',
      'const ok2 = new Date(`${key}T00:00:00.000Z`);',
      'const ok3 = d.getUTCDate() + d.getUTCMonth();',
      'const ok4 = new Date(start.getTime() + offset(a, b) * 60000);',
    ].join('\n');

    expect(scan('sample.ts', sample).map(({ line, pattern }) => `${line} ${pattern}`)).toEqual([
      '2 getter o setter local',
      '3 getter o setter local',
      '4 getter o setter local',
      '5 toISOString().slice(0, 10)',
      "6 .split('T')[0]",
      '7 toISOString().slice(0, 7)',
      `1 ${MULTI_ARG_NEW_DATE}`,
      `8 ${MULTI_ARG_NEW_DATE}`,
    ]);
  });

  it('R7.1 — ningún archivo de src/ arma fechas de calendario con la hora del servidor', () => {
    const report = offenses
      .filter((offense) => !isExcused(offense))
      .map(({ file, line, pattern, text }) => `${file}:${line} [${pattern}] ${text}`);

    expect(report).toEqual([]);
  });

  it('R7.1 — cada excepción tiene motivo y sigue haciendo falta', () => {
    const unused = EXCEPTIONS.filter(
      (e) => !offenses.some((o) => o.file === e.file && (e.snippet === undefined || o.text.includes(e.snippet))),
    );

    expect(EXCEPTIONS.every((e) => e.reason.trim().length > 0)).toBe(true);
    expect(unused).toEqual([]);
  });
});
