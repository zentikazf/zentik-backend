import { Matches } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

// Solo el formato. Que la fecha exista, el orden y el tope del rango cruzan campos: los valida el servicio.
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** #76 R1.2 — rango del reporte de tickets por día. Los dos extremos entran, en días de Asunción. */
export class TicketsDailyQueryDto {
  @ApiProperty({ example: '2026-11-01', description: 'Primer día del rango (YYYY-MM-DD, hora de Asunción)' })
  @Matches(DATE_ONLY, { message: 'La fecha "Desde" debe tener formato YYYY-MM-DD' })
  from: string;

  @ApiProperty({ example: '2026-11-30', description: 'Último día del rango, incluido (YYYY-MM-DD, hora de Asunción)' })
  @Matches(DATE_ONLY, { message: 'La fecha "Hasta" debe tener formato YYYY-MM-DD' })
  to: string;
}
