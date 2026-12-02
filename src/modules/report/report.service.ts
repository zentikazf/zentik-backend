import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { Prisma } from '@prisma/client';
import { AppException } from '../../common/filters/app-exception';
import {
  addDays,
  businessDayKey,
  businessDayRange,
  businessDayStart,
  businessMonthKey,
  businessMonthRange,
  businessTodayKey,
  dateOnly,
  dateOnlyRange,
  hasIsoParam,
  rangeEnd,
  rangeStart,
  toDayKey,
} from '../../common/utils/business-time';
import { csvEscape } from '../ticket/ticket.service';
import { timeEntryDaysWhere } from '../time-tracking/time-tracking.service';

export interface DateRange {
  startDate: Date;
  endDate: Date;
}

/** #76 — una fila por cliente; `counts` va alineado con `TicketsDailyReport.days`. */
export interface TicketsDailyRow {
  clientId: string;
  clientName: string;
  counts: number[];
  total: number;
}

/** #76 R1.6 — matriz clientes × días, con los días en hora de Asunción. */
export interface TicketsDailyReport {
  from: string;
  to: string;
  days: string[];
  rows: TicketsDailyRow[];
  totals: number[];
  grandTotal: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * #76 D9 / #77 R10.1: tope de días por pedido, para no armar una tabla de miles de columnas, una consulta sin cota ni
 * un bucle sincrónico por día (el burndown) que frene el proceso.
 */
const MAX_RANGE_DAYS = 366;

/**
 * #77 R10.1 — cuántos valores de `values` son <= cada borde. Los bordes tienen que llegar en orden ascendente: el
 * puntero solo avanza, así que un rango de D días sobre N valores cuesta O(N log N + D), no O(N × D).
 */
function sortedCounter(values: number[]): (edge: number) => number {
  const sorted = [...values].sort((a, b) => a - b);
  let count = 0;
  return (edge) => {
    while (count < sorted.length && sorted[count] <= edge) count++;
    return count;
  };
}

@Injectable()
export class MetricsAggregator {
  constructor(private readonly prisma: PrismaService) {}

  async getTaskCompletionRate(projectId: string, range: DateRange) {
    const result = await this.prisma.$queryRaw<
      { total: bigint; completed: bigint }[]
    >`
      SELECT
        COUNT(*)::bigint AS total,
        COUNT(*) FILTER (WHERE status = 'DONE')::bigint AS completed
      FROM tasks
      WHERE project_id = ${projectId}
        AND created_at >= ${range.startDate}
        AND created_at <= ${range.endDate}
    `;

    const row = result[0];
    const total = Number(row?.total || 0);
    const completed = Number(row?.completed || 0);
    return {
      total,
      completed,
      rate: total > 0 ? parseFloat(((completed / total) * 100).toFixed(2)) : 0,
    };
  }

  /** #77 R3.3: `hours` es la condición de horas (alias `te`) que arma `ReportService.hoursSql`. */
  async getTimeDistribution(projectId: string, hours: Prisma.Sql) {
    return this.prisma.$queryRaw<
      { user_id: string; user_name: string; task_title: string; total_minutes: bigint }[]
    >`
      SELECT
        te.user_id,
        u.name AS user_name,
        t.title AS task_title,
        COALESCE(SUM(te.duration), 0)::bigint AS total_minutes
      FROM time_entries te
      JOIN tasks t ON te.task_id = t.id
      JOIN users u ON te.user_id = u.id
      WHERE t.project_id = ${projectId}
        AND ${hours}
      GROUP BY te.user_id, u.name, t.title
      ORDER BY total_minutes DESC
    `;
  }
}

@Injectable()
export class ReportService {
  private readonly logger = new Logger(ReportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly metrics: MetricsAggregator,
  ) {}

  async getOverview(orgId: string, startDate?: string, endDate?: string) {
    const range = this.buildDateRange(startDate, endDate);

    const [
      projectCount,
      activeProjects,
      totalMembers,
      tasksByStatus,
      recentActivity,
    ] = await Promise.all([
      this.prisma.project.count({ where: { organizationId: orgId } }),
      this.prisma.project.count({
        where: { organizationId: orgId, status: { in: ['DISCOVERY', 'PLANNING', 'DEVELOPMENT', 'TESTING', 'DEPLOY', 'SUPPORT'] } },
      }),
      this.prisma.organizationMember.count({
        where: { organizationId: orgId },
      }),
      this.prisma.$queryRaw<{ status: string; count: bigint }[]>`
        SELECT t.status, COUNT(*)::bigint AS count
        FROM tasks t
        JOIN projects p ON t.project_id = p.id
        WHERE p.organization_id = ${orgId}
          AND t.created_at >= ${range.startDate}
          AND t.created_at <= ${range.endDate}
        GROUP BY t.status
      `,
      this.prisma.auditLog.findMany({
        where: {
          organizationId: orgId,
          createdAt: { gte: range.startDate, lte: range.endDate },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: { user: { select: { id: true, name: true } } },
      }),
    ]);

    return {
      summary: {
        totalProjects: projectCount,
        activeProjects,
        totalMembers,
      },
      tasksByStatus: tasksByStatus.map((r) => ({
        status: r.status,
        count: Number(r.count),
      })),
      recentActivity,
      period: range,
    };
  }

  async getProductivity(orgId: string, startDate?: string, endDate?: string) {
    const range = this.buildDateRange(startDate, endDate);
    const hours = this.hoursSql(startDate, endDate);

    const productivity = await this.prisma.$queryRaw<
      {
        user_id: string;
        user_name: string;
        tasks_completed: bigint;
        total_hours: number;
        avg_completion_days: number;
      }[]
    >`
      SELECT
        u.id AS user_id,
        u.name AS user_name,
        COUNT(t.id) FILTER (WHERE t.status = 'DONE')::bigint AS tasks_completed,
        COALESCE(SUM(te.duration) / 60.0, 0) AS total_hours,
        COALESCE(AVG(
          EXTRACT(EPOCH FROM (t.updated_at - t.created_at)) / 86400
        ) FILTER (WHERE t.status = 'DONE'), 0) AS avg_completion_days
      FROM users u
      JOIN organization_members om ON u.id = om.user_id
      LEFT JOIN task_assignments ta ON u.id = ta.user_id
      LEFT JOIN tasks t ON ta.task_id = t.id
        AND t.updated_at >= ${range.startDate}
        AND t.updated_at <= ${range.endDate}
      LEFT JOIN time_entries te ON t.id = te.task_id AND te.user_id = u.id
        AND ${hours}
      WHERE om.organization_id = ${orgId}
      GROUP BY u.id, u.name
      ORDER BY tasks_completed DESC
    `;

    return {
      members: productivity.map((row) => ({
        userId: row.user_id,
        userName: row.user_name,
        tasksCompleted: Number(row.tasks_completed),
        totalHours: parseFloat(Number(row.total_hours).toFixed(2)),
        avgCompletionDays: parseFloat(Number(row.avg_completion_days).toFixed(1)),
      })),
      period: range,
    };
  }

  async getProfitability(orgId: string, startDate?: string, endDate?: string) {
    const range = this.buildDateRange(startDate, endDate);
    const hours = this.hoursSql(startDate, endDate);

    const profitability = await this.prisma.$queryRaw<
      {
        project_id: string;
        project_name: string;
        total_hours: number;
      }[]
    >`
      SELECT
        p.id AS project_id,
        p.name AS project_name,
        COALESCE(SUM(te.duration) / 60.0, 0) AS total_hours
      FROM projects p
      LEFT JOIN tasks t ON p.id = t.project_id
      LEFT JOIN time_entries te ON t.id = te.task_id
        AND ${hours}
      WHERE p.organization_id = ${orgId}
      GROUP BY p.id, p.name
      ORDER BY total_hours DESC
    `;

    return {
      projects: profitability.map((row) => ({
        projectId: row.project_id,
        projectName: row.project_name,
        totalHours: parseFloat(Number(row.total_hours).toFixed(2)),
      })),
      period: range,
    };
  }

  async getBurndown(projectId: string, startDate?: string, endDate?: string) {
    const range = this.buildDateRange(startDate, endDate);
    const { from, to } = this.buildDayRange(startDate, endDate);
    this.assertMaxRangeDays(from, to, (dateOnly(to).getTime() - dateOnly(from).getTime()) / DAY_MS + 1);

    // #77 R3.2 / D5: los días y sus bordes salen de Node (business-time), no de la zona horaria de Postgres.
    // Cada punto es la foto al empezar ese día de Paraguay, como antes con la medianoche UTC: un cierre de las
    // 22:00 cuenta con los demás cierres de su día.
    const tasks = await this.prisma.task.findMany({
      where: { projectId },
      select: { status: true, createdAt: true, updatedAt: true, endDate: true },
    });

    // #77 R10.1: con historial, no con el estado de hoy. Una DONE se cierra en su endDate (sin endDate, en
    // updatedAt); una CANCELLED, en updatedAt, porque no hay fecha de cancelación. Nunca antes de crearse: un
    // endDate elegido como fecha se guarda a medianoche UTC y puede caer antes del alta del mismo día. Así las
    // cerradas hasta un borde son siempre parte de las creadas hasta ese borde, y la resta nunca da negativo.
    const closings = tasks
      .filter((t) => t.status === 'DONE' || t.status === 'CANCELLED')
      .map((t) => ({
        done: t.status === 'DONE',
        at: Math.max(t.createdAt.getTime(), ((t.status === 'DONE' && t.endDate) || t.updatedAt).getTime()),
      }));
    const createdUpTo = sortedCounter(tasks.map((t) => t.createdAt.getTime()));
    const closedUpTo = sortedCounter(closings.map((c) => c.at));
    const completedUpTo = sortedCounter(closings.filter((c) => c.done).map((c) => c.at));

    const chartData: { date: Date; remaining: number; completed: number }[] = [];
    for (let day = from; day <= to; day = addDays(day, 1)) {
      const edge = businessDayStart(day).getTime();
      chartData.push({
        date: dateOnly(day),
        remaining: createdUpTo(edge) - closedUpTo(edge),
        completed: completedUpTo(edge),
      });
    }

    return { chartData, period: range };
  }

  async getVelocity(projectId: string, startDate?: string, endDate?: string) {
    const range = this.buildDateRange(startDate, endDate);
    // #77 R1.1: las fechas de un sprint se eligen como fecha ('YYYY-MM-DD' → medianoche UTC) y van por la fecha
    // misma, como hasta ahora. Con los bordes de las 00:00 de Paraguay (03:00Z) quedaría afuera el sprint que
    // empieza el primer día del rango.
    const days = this.buildDayRange(startDate, endDate);

    const velocity = await this.prisma.$queryRaw<
      {
        sprint_id: string;
        sprint_name: string;
        planned_points: bigint;
        completed_points: bigint;
        tasks_planned: bigint;
        tasks_completed: bigint;
      }[]
    >`
      SELECT
        s.id AS sprint_id,
        s.name AS sprint_name,
        COALESCE(SUM(t.story_points), 0)::bigint AS planned_points,
        COALESCE(SUM(t.story_points) FILTER (WHERE t.status = 'DONE'), 0)::bigint AS completed_points,
        COUNT(t.id)::bigint AS tasks_planned,
        COUNT(t.id) FILTER (WHERE t.status = 'DONE')::bigint AS tasks_completed
      FROM sprints s
      LEFT JOIN tasks t ON s.id = t.sprint_id
      WHERE s.project_id = ${projectId}
        AND s.start_date >= ${dateOnly(days.from)}
        AND s.end_date <= ${dateOnly(days.to)}
      GROUP BY s.id, s.name, s.start_date
      ORDER BY s.start_date ASC
    `;

    return {
      sprints: velocity.map((row) => ({
        sprintId: row.sprint_id,
        sprintName: row.sprint_name,
        plannedPoints: Number(row.planned_points),
        completedPoints: Number(row.completed_points),
        tasksPlanned: Number(row.tasks_planned),
        tasksCompleted: Number(row.tasks_completed),
      })),
      period: range,
    };
  }

  async getTimeDistribution(projectId: string, startDate?: string, endDate?: string) {
    const range = this.buildDateRange(startDate, endDate);
    const distribution = await this.metrics.getTimeDistribution(projectId, this.hoursSql(startDate, endDate));

    return {
      entries: distribution.map((row) => ({
        userId: row.user_id,
        userName: row.user_name,
        taskTitle: row.task_title,
        totalMinutes: Number(row.total_minutes),
        totalHours: parseFloat((Number(row.total_minutes) / 60).toFixed(2)),
      })),
      period: range,
    };
  }

  async getPersonalSummary(userId: string, startDate?: string, endDate?: string) {
    const range = this.buildDateRange(startDate, endDate);
    const days = this.buildDayRange(startDate, endDate);
    // #77 R3.4: "próximos" compara fechas (dueDate es la medianoche UTC del día elegido), de hoy en Paraguay a siete
    // días después: la que vence hoy sigue adentro hasta que termina el día.
    const today = businessTodayKey();

    const [tasksCompleted, totalTimeMinutes, activeTasks, upcomingDue] = await Promise.all([
      this.prisma.task.count({
        where: {
          assignments: { some: { userId } },
          status: 'DONE',
          updatedAt: { gte: range.startDate, lte: range.endDate },
        },
      }),
      this.prisma.timeEntry.aggregate({
        where: {
          userId,
          // #77 R3.3: por workedOn, o sin workedOn por el día de Paraguay de startTime; así entran las cargas
          // manuales, que no tienen endTime. Con un ISO completo, como antes (R1.2).
          ...(hasIsoParam(startDate, endDate)
            ? { startTime: { gte: range.startDate }, endTime: { lte: range.endDate } }
            : timeEntryDaysWhere(days.from, days.to)),
        },
        _sum: { duration: true },
      }),
      this.prisma.task.count({
        where: {
          assignments: { some: { userId } },
          status: { in: ['IN_PROGRESS', 'IN_REVIEW'] },
        },
      }),
      this.prisma.task.findMany({
        where: {
          assignments: { some: { userId } },
          status: { notIn: ['DONE', 'CANCELLED'] },
          dueDate: dateOnlyRange(today, addDays(today, 7)),
        },
        select: { id: true, title: true, dueDate: true, priority: true, status: true },
        orderBy: { dueDate: 'asc' },
        take: 10,
      }),
    ]);

    const totalMinutes = totalTimeMinutes._sum.duration || 0;

    return {
      tasksCompleted,
      activeTasks,
      totalHours: parseFloat((totalMinutes / 60).toFixed(2)),
      upcomingDue,
      period: range,
    };
  }

  /**
   * #77 R1 / R3.1 — rango de instantes: 'YYYY-MM-DD' es un día de Paraguay con el último día entero, y un ISO
   * completo va tal cual (R1.2). Sin `startDate`, desde el 1° del mes de Paraguay; sin `endDate`, hasta ahora.
   */
  private buildDateRange(startDate?: string, endDate?: string): DateRange {
    const now = new Date();
    return {
      startDate: rangeStart(startDate || `${businessMonthKey(now)}-01`),
      endDate: endDate ? rangeEnd(endDate) : now,
    };
  }

  /**
   * #77 R1 — el mismo rango como días 'YYYY-MM-DD', para las fechas sin hora: 'YYYY-MM-DD' tal cual y un ISO por
   * su fecha UTC (R1.2). Sin fechas, del 1° del mes de Paraguay a hoy de Paraguay.
   */
  private buildDayRange(startDate?: string, endDate?: string): { from: string; to: string } {
    const now = new Date();
    return {
      from: startDate ? toDayKey(startDate) : `${businessMonthKey(now)}-01`,
      to: endDate ? toDayKey(endDate) : businessTodayKey(now),
    };
  }

  /**
   * #77 R3.3 — la condición de horas del SQL crudo (alias `te`), con la regla de `timeEntryDaysWhere` y los bordes
   * calculados en Node: una hora con `worked_on` cuenta por esa fecha, y una sin `worked_on`, por el día de Paraguay
   * de su `start_time`. Con un ISO completo, como antes: `start_time` con esos instantes (R1.2).
   */
  private hoursSql(startDate?: string, endDate?: string): Prisma.Sql {
    if (hasIsoParam(startDate, endDate)) {
      const range = this.buildDateRange(startDate, endDate);
      return Prisma.sql`te.start_time >= ${range.startDate} AND te.start_time <= ${range.endDate}`;
    }
    const { from, to } = this.buildDayRange(startDate, endDate);
    const { gte, lte } = businessDayRange(from, to);
    return Prisma.sql`(te.worked_on BETWEEN ${from}::date AND ${to}::date
      OR (te.worked_on IS NULL AND te.start_time >= ${gte} AND te.start_time <= ${lte}))`;
  }

  /**
   * Reporte mensual del equipo — Cupo 1 (gerencial).
   * Por cada miembro (excluyendo Cliente) calcula:
   * - completedTasks: tareas DONE con endDate en el mes.
   * - totalSeconds: SUM de TimeEntry.duration (en SEGUNDOS) en el mes.
   * - hours: totalSeconds / 3600 (conversion server-side, no falsear unidades).
   * - avgDaysPerTask: promedio de (endDate - startDate) en dias para DONE del mes.
   * - onTimeTasks: tareas DONE con endDate <= dueDate (entregadas a tiempo).
   * - performancePct: (onTimeTasks / completedTasks) * 100 (1 decimal). null si completedTasks=0.
   */
  async getTeamMonthly(orgId: string, month?: string) {
    // Parsear mes en formato YYYY-MM (default: mes actual). #77 R3.1: el mes es el de Paraguay, de sus 00:00 del
    // 1° al último milisegundo del último día.
    const monthLabel = month && /^\d{4}-\d{2}$/.test(month) ? month : businessMonthKey(new Date());
    const { gte: monthStart, lte: monthEnd } = businessMonthRange(monthLabel);

    // Miembros del equipo (excluir rol Cliente)
    const members = await this.prisma.organizationMember.findMany({
      where: {
        organizationId: orgId,
        role: { name: { not: 'Cliente' } },
      },
      select: {
        user: { select: { id: true, name: true, image: true } },
        role: { select: { name: true } },
      },
    });

    const memberIds = members.map((m) => m.user.id);
    if (memberIds.length === 0) {
      return { month: monthLabel, items: [] };
    }

    // 1. Tareas DONE del mes por miembro (con endDate en el mes)
    const completedRaw = await this.prisma.taskAssignment.findMany({
      where: {
        userId: { in: memberIds },
        task: {
          status: 'DONE',
          endDate: { gte: monthStart, lte: monthEnd },
          project: { organizationId: orgId },
        },
      },
      select: {
        userId: true,
        task: {
          select: {
            startDate: true,
            endDate: true,
            dueDate: true,
          },
        },
      },
    });

    // 2. Suma de TimeEntry.duration por usuario (CONFIRMED en el mes)
    const timeAgg = await this.prisma.timeEntry.groupBy({
      by: ['userId'],
      where: {
        userId: { in: memberIds },
        status: 'CONFIRMED',
        // #77 R3.3: por workedOn, o sin workedOn por el día de Paraguay de startTime, del 1° al último día del mes.
        ...timeEntryDaysWhere(businessDayKey(monthStart), businessDayKey(monthEnd)),
        task: { project: { organizationId: orgId } },
      },
      _sum: { duration: true },
    });
    const secondsByUser = new Map<string, number>(
      timeAgg.map((r) => [r.userId, r._sum.duration || 0]),
    );

    // 3. Agregar por miembro
    const items = members.map((m) => {
      const userId = m.user.id;
      const userTasks = completedRaw.filter((r) => r.userId === userId);
      const completedTasks = userTasks.length;

      // avgDaysPerTask: solo tareas con startDate y endDate
      const validForAvg = userTasks.filter(
        (r) => r.task.startDate && r.task.endDate,
      );
      const avgDaysPerTask = validForAvg.length > 0
        ? validForAvg.reduce((sum, r) => {
            const days = (r.task.endDate!.getTime() - r.task.startDate!.getTime()) / (1000 * 60 * 60 * 24);
            return sum + days;
          }, 0) / validForAvg.length
        : 0;

      // onTimeTasks: endDate <= dueDate (sólo si dueDate existe)
      const onTimeTasks = userTasks.filter(
        (r) => r.task.dueDate && r.task.endDate && r.task.endDate.getTime() <= r.task.dueDate.getTime(),
      ).length;

      const performancePct = completedTasks > 0
        ? Math.round((onTimeTasks / completedTasks) * 1000) / 10 // 1 decimal
        : null;

      const totalSeconds = secondsByUser.get(userId) || 0;
      const hours = Math.round((totalSeconds / 3600) * 100) / 100;

      return {
        userId,
        name: m.user.name,
        image: m.user.image,
        role: m.role?.name || null,
        completedTasks,
        totalSeconds,
        hours,
        avgDaysPerTask: Math.round(avgDaysPerTask * 10) / 10,
        onTimeTasks,
        performancePct,
      };
    });

    // Ordenar: rendimiento desc (null al final), luego por horas desc
    items.sort((a, b) => {
      if (a.performancePct === null && b.performancePct === null) return b.hours - a.hours;
      if (a.performancePct === null) return 1;
      if (b.performancePct === null) return -1;
      const diff = b.performancePct - a.performancePct;
      if (diff !== 0) return diff;
      return b.hours - a.hours;
    });

    return { month: monthLabel, items };
  }

  /**
   * #76 — Tickets ingresados por día y por cliente, entre `from` y `to` (incluidos), en días de Asunción.
   * Cuenta todo lo que entró a la organización: cualquier estado y categoría (R1.4, D8).
   *
   * D1/D2: se traen los tickets de una ventana UTC ancha y se agrupan en memoria con `businessDayKey`, así
   * el corte no depende del huso de la base ni de aritmética de desfases.
   */
  async getTicketsDaily(orgId: string, from: string, to: string): Promise<TicketsDailyReport> {
    const fromUtc = this.parseDay(from);
    const toUtc = this.parseDay(to);
    if (fromUtc > toUtc) {
      throw new AppException('La fecha "Desde" no puede ser posterior a "Hasta"', 'INVALID_DATE_RANGE', 400, { from, to });
    }
    const dayCount = (toUtc - fromUtc) / DAY_MS + 1;
    this.assertMaxRangeDays(from, to, dayCount);

    // Todos los días del rango, también los de cero. Son fechas de calendario sin hora: contarlas en UTC no las corre.
    const days = Array.from({ length: dayCount }, (_, i) => new Date(fromUtc + i * DAY_MS).toISOString().slice(0, 10));
    const dayIndex = new Map(days.map((day, i) => [day, i]));

    // D2: [from − 1 día, to + 2 días) en UTC cubre el día de Asunción entero con cualquier desfase; el corte
    // exacto lo hace businessDayKey.
    const tickets = await this.prisma.ticket.findMany({
      where: {
        organizationId: orgId,
        createdAt: { gte: new Date(fromUtc - DAY_MS), lt: new Date(toUtc + 2 * DAY_MS) },
      },
      select: { clientId: true, createdAt: true, client: { select: { name: true } } },
    });

    const totals = new Array<number>(dayCount).fill(0);
    const rowsByClient = new Map<string, TicketsDailyRow>();
    for (const ticket of tickets) {
      const index = dayIndex.get(businessDayKey(ticket.createdAt));
      if (index === undefined) continue; // cae en la ventana ancha, fuera del rango
      let row = rowsByClient.get(ticket.clientId);
      if (!row) {
        row = {
          clientId: ticket.clientId,
          clientName: ticket.client.name,
          counts: new Array<number>(dayCount).fill(0),
          total: 0,
        };
        rowsByClient.set(ticket.clientId, row);
      }
      row.counts[index] += 1;
      row.total += 1;
      totals[index] += 1;
    }

    const rows = [...rowsByClient.values()].sort(
      (a, b) => b.total - a.total || a.clientName.localeCompare(b.clientName, 'es'),
    );
    const grandTotal = totals.reduce((sum, count) => sum + count, 0);

    return { from, to, days, rows, totals, grandTotal };
  }

  /**
   * #76 R2 — la misma matriz en CSV, con el formato del export de tickets: coma, CRLF, BOM UTF-8 y
   * `csvEscape`. Se arma sobre getTicketsDaily para que los números salgan de un solo lugar.
   */
  async exportTicketsDailyCsv(orgId: string, from: string, to: string): Promise<Buffer> {
    const report = await this.getTicketsDaily(orgId, from, to);
    const lines = [
      ['Cliente', ...report.days, 'Total'],
      ...report.rows.map((row) => [row.clientName, ...row.counts.map(String), String(row.total)]),
      ['Total', ...report.totals.map(String), String(report.grandTotal)],
    ].map((cols) => cols.map((value) => csvEscape(value)).join(','));

    // CRLF entre filas para Excel en Windows, y BOM UTF-8 para que lea bien las tildes.
    return Buffer.concat([Buffer.from('﻿', 'utf8'), Buffer.from(lines.join('\r\n'), 'utf8')]);
  }

  /** #76 D9 / #77 R10.1 — más de `MAX_RANGE_DAYS` días por pedido es un 400, en todos los reportes por día. */
  private assertMaxRangeDays(from: string, to: string, dayCount: number): void {
    if (dayCount > MAX_RANGE_DAYS) {
      throw new AppException(
        `El rango no puede superar los ${MAX_RANGE_DAYS} días`,
        'DATE_RANGE_TOO_LONG',
        400,
        { from, to, days: dayCount },
      );
    }
  }

  /** 'YYYY-MM-DD' → medianoche UTC de esa fecha de calendario. */
  private parseDay(value: string): number {
    const [year, month, day] = value.split('-').map(Number);
    const utc = Date.UTC(year, month - 1, day);
    // Date.UTC corre los desbordes (30/02 → 02/03): si la vuelta no da el mismo texto, la fecha no existe.
    if (Number.isNaN(utc) || new Date(utc).toISOString().slice(0, 10) !== value) {
      throw new AppException(`La fecha ${value} no existe`, 'INVALID_DATE', 400, { date: value });
    }
    return utc;
  }
}
