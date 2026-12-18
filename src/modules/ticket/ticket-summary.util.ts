import { TicketCloseReason, TicketStatus } from '@prisma/client';
import { AppException } from '../../common/filters/app-exception';
import { addDays, businessDayKey, dateOnly, hasIsoParam } from '../../common/utils/business-time';

/**
 * Soporte (BC3) — el resumen de la pestaña "Resumen": totales, medianas, por estado, por día, por cliente y
 * por asesor de los tickets ingresados en un período. La cuenta vive acá, sin Prisma, para probarla sola.
 */
export interface TicketsSummary {
  period: { from: string; to: string };
  totals: {
    created: number;
    previousCreated: number;
    resolved: number;
    messages: number;
    withSla: number;
    breached: number;
    breachedOpen: number;
    onTime: number;
    /** esperando-cliente (TKWAIT-R11): los cerrados por inactividad del cliente, que no entran en el SLA. */
    closedByInactivity: number;
    /** "Falta por asignar": los que siguen abiertos (`OPEN_STATUSES`) sin ningún responsable. */
    unassignedOpen: number;
    firstResponseMedianMinutes: number | null;
    resolutionMedianMinutes: number | null;
  };
  byStatus: Record<TicketStatus, number>;
  /**
   * Por día de ingreso. `resolvedNotBreached` son los resueltos sin SLA vencido: con `breached` no se pisan, así el
   * gráfico parte cada barra en vencidos, resueltos y el resto sin contar dos veces a un resuelto tarde.
   */
  byDay: { day: string; created: number; resolved: number; breached: number; resolvedNotBreached: number }[];
  byClient: { clientId: string; name: string; count: number }[];
  byAssignee: {
    userId: string | null;
    name: string | null;
    image: string | null;
    count: number;
    firstResponseMedianMinutes: number | null;
    onTimePct: number | null;
  }[];
}

/** Lo que el resumen lee de cada ticket: el `select` de `getTicketsSummary`. */
export interface SummaryTicket {
  createdAt: Date;
  status: TicketStatus;
  firstResponseAt: Date | null;
  resolvedAt: Date | null;
  responseDeadline: Date | null;
  resolutionDeadline: Date | null;
  slaResponseBreached: boolean;
  slaResolutionBreached: boolean;
  closeReason: TicketCloseReason | null;
  clientId: string;
  client: { name: string };
  task: { assignments: { user: { id: string; name: string; image: string | null } }[] } | null;
}

/** El período validado: días 'YYYY-MM-DD' de Paraguay, con los dos bordes incluidos. */
export interface SummaryRange {
  from: string;
  to: string;
  days: number;
}

/** #80 R4.5: por cantidad, de mayor a menor, y después por nombre. */
export function byCountThenName(a: { count: number; name: string }, b: { count: number; name: string }): number {
  return b.count - a.count || a.name.localeCompare(b.name, 'es');
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/** El mismo tope que los reportes por día (#76 D9 / #77 R10.1). */
const MAX_RANGE_DAYS = 366;

/**
 * Los estados en los que un ticket sigue abierto: un vencido ahí todavía se puede atender. Esperando al cliente
 * también (TKWAIT-R12).
 */
const OPEN_STATUSES: TicketStatus[] = ['OPEN', 'IN_PROGRESS', 'IN_REVIEW', 'WAITING_CLIENT'];

/**
 * 'YYYY-MM-DD' → medianoche UTC de esa fecha; cualquier otra cosa (un ISO con hora incluido), o una fecha que no
 * existe, es 400. La cuenta pasa por `business-time.ts`, como pide el guard de fechas de calendario (#77 R7).
 */
function parseDay(value: string): number {
  const utc = hasIsoParam(value) ? NaN : dateOnly(value).getTime();
  // El parser corre los desbordes (30/02 → 02/03): si la vuelta no da el mismo día, la fecha no existe.
  if (Number.isNaN(utc) || addDays(value, 0) !== value) {
    throw new AppException(`La fecha ${value} no existe`, 'INVALID_DATE', 400, { date: value });
  }
  return utc;
}

/**
 * El período del resumen, con las mismas reglas y códigos que los reportes por día: las dos fechas son
 * obligatorias y van como 'YYYY-MM-DD', "Desde" no pasa a "Hasta" y son 366 días como mucho.
 */
export function parseSummaryRange(from: string | undefined, to: string | undefined): SummaryRange {
  if (!from || !to) {
    throw new AppException('Las fechas "Desde" y "Hasta" son obligatorias', 'DATE_RANGE_REQUIRED', 400, {
      createdFrom: from ?? null,
      createdTo: to ?? null,
    });
  }
  const fromUtc = parseDay(from);
  const toUtc = parseDay(to);
  if (fromUtc > toUtc) {
    throw new AppException('La fecha "Desde" no puede ser posterior a "Hasta"', 'INVALID_DATE_RANGE', 400, { from, to });
  }
  const days = (toUtc - fromUtc) / DAY_MS + 1;
  if (days > MAX_RANGE_DAYS) {
    throw new AppException(`El rango no puede superar los ${MAX_RANGE_DAYS} días`, 'DATE_RANGE_TOO_LONG', 400, {
      from,
      to,
      days,
    });
  }
  return { from, to, days };
}

/** Mediana en minutos, redondeada; null sin valores. */
function medianMinutes(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return Math.round(median / MINUTE_MS);
}

/** Tiempo de reloj (no hábil), en ms, entre la creación y la primera respuesta, de los que tienen respuesta. */
function firstResponseMs(tickets: SummaryTicket[]): number[] {
  return tickets.flatMap((t) => (t.firstResponseAt ? [t.firstResponseAt.getTime() - t.createdAt.getTime()] : []));
}

/**
 * esperando-cliente (TKWAIT-R11): cerrado por el job al quinto día hábil sin respuesta. Un ticket reabierto a mano
 * conserva el `closeReason` viejo, por eso se mira también el estado.
 */
function isInactivityClose(t: SummaryTicket): boolean {
  return t.status === 'CLOSED' && t.closeReason === 'CLIENT_INACTIVITY';
}

/** Con SLA: tiene plazo y no es un cierre por inactividad del cliente, que queda afuera del cumplimiento (R11). */
function hasSla(t: SummaryTicket): boolean {
  return !isInactivityClose(t) && (t.responseDeadline !== null || t.resolutionDeadline !== null);
}

/** Vencido: tiene SLA y `sla-cron` ya marcó vencida la respuesta o la resolución. */
function isBreached(t: SummaryTicket): boolean {
  return hasSla(t) && (t.slaResponseBreached || t.slaResolutionBreached);
}

/** "En plazo" = con SLA y sin vencer (un abierto que todavía no venció cuenta como en plazo), sobre los con SLA. */
function onTimePct(tickets: SummaryTicket[]): number | null {
  const withSla = tickets.filter(hasSla).length;
  if (withSla === 0) return null;
  return Math.round(((withSla - tickets.filter(isBreached).length) / withSla) * 100);
}

/**
 * El resumen de `tickets`, que ya son los del período con los filtros. `previousCreated` y `messages` los
 * cuenta la base aparte.
 */
export function summarizeTickets(
  tickets: SummaryTicket[],
  range: SummaryRange,
  previousCreated: number,
  messages: number,
): TicketsSummary {
  const withSla = tickets.filter(hasSla).length;
  const breached = tickets.filter(isBreached);
  const resolved = tickets.filter((t) => t.status === 'RESOLVED');

  const byStatus: Record<TicketStatus, number> = {
    OPEN: 0,
    IN_PROGRESS: 0,
    IN_REVIEW: 0,
    RESOLVED: 0,
    CLOSED: 0,
    WAITING_CLIENT: 0,
  };
  const byDay = Array.from({ length: range.days }, (_, i) => ({
    day: addDays(range.from, i),
    created: 0,
    resolved: 0,
    breached: 0,
    resolvedNotBreached: 0,
  }));
  const dayRows = new Map(byDay.map((row) => [row.day, row]));
  const clients = new Map<string, { clientId: string; name: string; count: number }>();
  const assignees = new Map<string, { user: { id: string; name: string; image: string | null }; tickets: SummaryTicket[] }>();
  const unassigned: SummaryTicket[] = [];

  for (const t of tickets) {
    byStatus[t.status] += 1;

    // El día de Paraguay en que entró: las 02:30 UTC del 16 son las 23:30 del 15.
    const day = dayRows.get(businessDayKey(t.createdAt));
    if (day) {
      day.created += 1;
      const breachedTicket = isBreached(t);
      if (t.status === 'RESOLVED') day.resolved += 1;
      if (breachedTicket) day.breached += 1;
      if (t.status === 'RESOLVED' && !breachedTicket) day.resolvedNotBreached += 1;
    }

    const client = clients.get(t.clientId) ?? { clientId: t.clientId, name: t.client.name, count: 0 };
    client.count += 1;
    clients.set(t.clientId, client);

    // Un ticket con dos asesores cuenta para los dos, como los contadores de la bandeja (#80 D4).
    const users = t.task?.assignments.map((a) => a.user) ?? [];
    if (users.length === 0) unassigned.push(t);
    for (const user of users) {
      const entry = assignees.get(user.id) ?? { user, tickets: [] };
      entry.tickets.push(t);
      assignees.set(user.id, entry);
    }
  }

  const byAssignee: TicketsSummary['byAssignee'] = [...assignees.values()]
    .map(({ user, tickets: own }) => ({
      userId: user.id,
      name: user.name,
      image: user.image,
      count: own.length,
      firstResponseMedianMinutes: medianMinutes(firstResponseMs(own)),
      onTimePct: onTimePct(own),
    }))
    .sort(byCountThenName);
  // "Sin asignar" va al final, sin importar cuántos tenga.
  if (unassigned.length > 0) {
    byAssignee.push({
      userId: null,
      name: null,
      image: null,
      count: unassigned.length,
      firstResponseMedianMinutes: medianMinutes(firstResponseMs(unassigned)),
      onTimePct: onTimePct(unassigned),
    });
  }

  return {
    period: { from: range.from, to: range.to },
    totals: {
      created: tickets.length,
      previousCreated,
      resolved: resolved.length,
      messages,
      withSla,
      breached: breached.length,
      breachedOpen: breached.filter((t) => OPEN_STATUSES.includes(t.status)).length,
      onTime: withSla - breached.length,
      closedByInactivity: tickets.filter(isInactivityClose).length,
      unassignedOpen: unassigned.filter((t) => OPEN_STATUSES.includes(t.status)).length,
      firstResponseMedianMinutes: medianMinutes(firstResponseMs(tickets)),
      resolutionMedianMinutes: medianMinutes(
        resolved.flatMap((t) => (t.resolvedAt ? [t.resolvedAt.getTime() - t.createdAt.getTime()] : [])),
      ),
    },
    byStatus,
    byDay,
    byClient: [...clients.values()].sort(byCountThenName),
    byAssignee,
  };
}
