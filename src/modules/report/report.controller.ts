import {
  Controller,
  Get,
  Param,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import type { Response } from 'express';
import { AuthGuard, PermissionsGuard } from '../auth/guards';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { AuthenticatedUser } from '../../common/interfaces/request.interface';
import { ReportService } from './report.service';
import { TicketsDailyQueryDto } from './dto/tickets-daily-query.dto';

@ApiTags('Reports')
@ApiBearerAuth()
@UseGuards(AuthGuard, PermissionsGuard)
@Permissions('read:projects')
@Controller()
export class ReportController {
  constructor(private readonly reportService: ReportService) {}

  @Get('organizations/:orgId/reports/overview')
  @ApiOperation({ summary: 'Dashboard ejecutivo de la organizacion' })
  @ApiQuery({ name: 'startDate', required: false, type: String })
  @ApiQuery({ name: 'endDate', required: false, type: String })
  async getOverview(
    @Param('orgId') orgId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.reportService.getOverview(orgId, startDate, endDate);
  }

  @Get('organizations/:orgId/reports/productivity')
  @ApiOperation({ summary: 'Productividad del equipo' })
  @ApiQuery({ name: 'startDate', required: false, type: String })
  @ApiQuery({ name: 'endDate', required: false, type: String })
  async getProductivity(
    @Param('orgId') orgId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.reportService.getProductivity(orgId, startDate, endDate);
  }

  @Get('organizations/:orgId/reports/profitability')
  @ApiOperation({ summary: 'Rentabilidad por proyecto' })
  @ApiQuery({ name: 'startDate', required: false, type: String })
  @ApiQuery({ name: 'endDate', required: false, type: String })
  async getProfitability(
    @Param('orgId') orgId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.reportService.getProfitability(orgId, startDate, endDate);
  }

  @Get('projects/:projectId/reports/burndown')
  @ApiOperation({ summary: 'Grafico burndown del sprint' })
  @ApiQuery({ name: 'startDate', required: false, type: String })
  @ApiQuery({ name: 'endDate', required: false, type: String })
  async getBurndown(
    @Param('projectId') projectId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.reportService.getBurndown(projectId, startDate, endDate);
  }

  @Get('projects/:projectId/reports/velocity')
  @ApiOperation({ summary: 'Grafico de velocidad del equipo' })
  @ApiQuery({ name: 'startDate', required: false, type: String })
  @ApiQuery({ name: 'endDate', required: false, type: String })
  async getVelocity(
    @Param('projectId') projectId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.reportService.getVelocity(projectId, startDate, endDate);
  }

  @Get('projects/:projectId/reports/time-distribution')
  @ApiOperation({ summary: 'Distribucion de tiempo por miembro y tarea' })
  @ApiQuery({ name: 'startDate', required: false, type: String })
  @ApiQuery({ name: 'endDate', required: false, type: String })
  async getTimeDistribution(
    @Param('projectId') projectId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.reportService.getTimeDistribution(projectId, startDate, endDate);
  }

  @Get('users/me/reports/summary')
  @ApiOperation({ summary: 'Resumen de productividad personal' })
  @ApiQuery({ name: 'startDate', required: false, type: String })
  @ApiQuery({ name: 'endDate', required: false, type: String })
  async getPersonalSummary(
    @CurrentUser() user: AuthenticatedUser,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.reportService.getPersonalSummary(user.id, startDate, endDate);
  }

  @Get('organizations/:orgId/reports/team-monthly')
  @Permissions('manage:projects')
  @ApiOperation({ summary: 'Reporte mensual del equipo (solo Cupo 1: Owner/PM/PO/TechLead)' })
  @ApiQuery({ name: 'month', required: false, type: String, description: 'YYYY-MM (default: mes actual)' })
  async getTeamMonthly(
    @Param('orgId') orgId: string,
    @Query('month') month?: string,
  ) {
    return this.reportService.getTeamMonthly(orgId, month);
  }

  /**
   * #76 — Tickets ingresados por día y por cliente. `manage:projects` de método: el `read:projects` de la
   * clase lo tienen los usuarios del portal, y el permiso del método reemplaza al de la clase.
   */
  @Get('organizations/:orgId/reports/tickets-daily')
  @Permissions('manage:projects')
  @ApiOperation({ summary: 'Tickets ingresados por día y por cliente (días de Asunción, máx. 366)' })
  async getTicketsDaily(
    @Param('orgId') orgId: string,
    @Query() query: TicketsDailyQueryDto,
  ) {
    return this.reportService.getTicketsDaily(orgId, query.from, query.to);
  }

  /** #76 R2 — la misma matriz en CSV, con el mismo permiso y la misma validación. */
  @Get('organizations/:orgId/reports/tickets-daily/export')
  @Permissions('manage:projects')
  @ApiOperation({ summary: 'Exportar los tickets ingresados por día y por cliente como CSV (UTF-8 BOM)' })
  async exportTicketsDailyCsv(
    @Param('orgId') orgId: string,
    @Query() query: TicketsDailyQueryDto,
    @Res({ passthrough: false }) res: Response,
  ): Promise<void> {
    const buffer = await this.reportService.exportTicketsDailyCsv(orgId, query.from, query.to);
    // from y to ya pasaron el @Matches YYYY-MM-DD del DTO: no pueden romper el header.
    const filename = `tickets-por-dia_${query.from}_${query.to}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', buffer.length.toString());
    res.send(buffer);
  }
}
