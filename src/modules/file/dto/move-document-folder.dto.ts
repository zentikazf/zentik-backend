import { IsNotEmpty, IsString, ValidateIf } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

/**
 * Mover un documento a otra carpeta de su árbol (DOC-R15). `folderId` es obligatorio: `null`
 * lleva el documento a la raíz; un texto vacío, un valor que no es texto o el campo ausente son 400.
 */
export class MoveDocumentFolderDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Carpeta destino, del mismo árbol del documento. null lleva el documento a la raíz.',
  })
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @IsNotEmpty()
  folderId!: string | null;
}
