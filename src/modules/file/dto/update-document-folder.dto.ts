import { IsBoolean, IsNotEmpty, IsOptional, IsString, ValidateIf } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Renombrar, mover o mostrar/ocultar una carpeta. Cada campo es opcional; solo se cambia lo que viene.
 *
 * `parentId` usa `@IsOptional()` porque `null` es un valor válido (mover a la raíz). `name` y
 * `clientVisible` usan `@ValidateIf` en vez de `@IsOptional()`, que descartaría la validación
 * con `null` y lo dejaría pasar: mandarlos en `null` es un 400.
 */
export class UpdateDocumentFolderDto {
  @ApiPropertyOptional({ description: 'Nombre nuevo (1 a 120 caracteres, sin contar espacios al borde)' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  name?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Carpeta padre nueva, del mismo árbol. null mueve la carpeta a la raíz.',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  parentId?: string | null;

  @ApiPropertyOptional({ description: 'Si el cliente ve la carpeta en el portal. Cambia solo esta carpeta.' })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  clientVisible?: boolean;
}
