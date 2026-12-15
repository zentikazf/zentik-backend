import { IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Crear una carpeta en el árbol de documentos de un proyecto o de un cliente.
 * El largo del nombre (1 a 120 sin espacios al borde) lo valida el servicio, después del trim.
 */
export class CreateDocumentFolderDto {
  @ApiProperty({ description: 'Nombre de la carpeta (1 a 120 caracteres, sin contar espacios al borde)' })
  @IsString()
  name!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Carpeta padre del mismo árbol. Sin valor (o null), la carpeta va a la raíz.',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  parentId?: string | null;
}
