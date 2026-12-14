import { Prisma, TicketStatus } from '@prisma/client';
import { businessMinutesBetween, calculateBusinessDeadline, parseBusinessDays } from '../sla/sla.util';

/**
 * esperando-cliente: la espera del cliente ("Esperando al cliente", WAITING_CLIENT).
 *
 * Funciones puras (más una lectura del calendario), sin estado y sin provider: las usan
 * TicketService (detalle, cancelación, kanban), MessageService (la respuesta del cliente
 * en el chat) y el job de recordatorios y cierre por inactividad. Ninguno copia la lógica:
 * todas las entradas y salidas de la espera pasan por acá.
 */

/** Cliente Prisma suelto o `tx`: solo hacen falta las dos tablas del calendario. */
type CalendarDb = Pick<Prisma.TransactionClient, 'businessHoursConfig' | 'holiday'>;

/**
 * Horario hábil + feriados de la org, en la forma que esperan `calculateBusinessDeadline`
 * y `businessMinutesBetween`. Sin `BusinessHoursConfig` vale el horario por defecto.
 * `db` es `this.prisma` o el `tx` de quien llama.
 */
export async function loadBusinessCalendar(db: CalendarDb, organizationId: string) {
  const [businessHours, holidayRows] = await Promise.all([
    db.businessHoursConfig.findUnique({ where: { organizationId } }),
    db.holiday.findMany({ where: { organizationId }, select: { date: true } }),
  ]);
  const bhConfig = businessHours
    ? { start: businessHours.businessHoursStart, end: businessHours.businessHoursEnd, days: parseBusinessDays(businessHours.businessDays), timezone: businessHours.timezone }
    : undefined;
  return { bhConfig, holidays: holidayRows.map((h) => h.date) };
}

/**
 * Campos que abren una espera (TKWAIT-R1/R3/R13). Cada entrada arranca de cero la cuenta
 * de días y recordatorios. Pedir datos desde Abierto es la primera respuesta: quien
 * escriba `firstResponseAt` escribe su FIRST_RESPONSE.
 */
export function enterWaiting(
  ticket: { status: TicketStatus; firstResponseAt: Date | null },
  now: Date,
): { waitingSince: Date; waitingRemindersSent: number; firstResponseAt?: Date } {
  return {
    waitingSince: now,
    waitingRemindersSent: 0,
    ...(ticket.status === 'OPEN' && !ticket.firstResponseAt && { firstResponseAt: now }),
  };
}

/**
 * Campos que cierran la espera (TKWAIT-R5). El plazo de resolución se corre por los
 * minutos hábiles esperados, con el calendario de la org. Los flags de SLA vencido no se
 * tocan: lo vencido antes de la espera sigue vencido (S9).
 */
export async function leaveWaiting(
  db: CalendarDb,
  ticket: { organizationId: string; waitingSince: Date | null; resolutionDeadline: Date | null },
  now: Date,
): Promise<{ waitingSince: null; resolutionDeadline?: Date }> {
  if (!ticket.waitingSince || !ticket.resolutionDeadline) return { waitingSince: null };
  const { bhConfig, holidays } = await loadBusinessCalendar(db, ticket.organizationId);
  const paused = businessMinutesBetween(ticket.waitingSince, now, bhConfig, holidays);
  // Con 0 minutos el plazo queda igual: calculateBusinessDeadline(d, 0) movería un
  // plazo fuera de horario (ej. las 17:30) al arranque de la jornada siguiente.
  if (paused <= 0) return { waitingSince: null };
  return {
    waitingSince: null,
    resolutionDeadline: calculateBusinessDeadline(ticket.resolutionDeadline, paused, bhConfig, holidays),
  };
}
