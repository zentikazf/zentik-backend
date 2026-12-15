import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../auth/guards/auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../common/interfaces/request.interface';
import { AppException } from '../../common/filters/app-exception';
import { DocumentFolderService, DocumentTree } from './document-folder.service';
import { FilePermissionsService } from './file.permissions';
import { CreateDocumentFolderDto } from './dto/create-document-folder.dto';
import { UpdateDocumentFolderDto } from './dto/update-document-folder.dto';
import { MoveDocumentFolderDto } from './dto/move-document-folder.dto';

/**
 * documentos-carpetas: rutas de carpetas del equipo (carpetas, mover un documento de carpeta y
 * el árbol completo).
 *
 * Cada ruta chequea, en este orden:
 *   1. equipo (DOC-R4): un usuario cliente recibe 403 antes de consultar nada;
 *   2. organización (DOC-R6): el proyecto, cliente, carpeta o documento tiene que ser de la org del
 *      usuario, si no 404 (sin revelar si existe en otra);
 *   3. gestor (DOC-R5), solo en las rutas que cambian el árbol: en un proyecto,
 *      `canManageProjectDocument`; en un cliente, cualquier miembro del equipo de su org, que ya
 *      quedó probado con 1 y 2. Listar las carpetas o el árbol lo puede cualquier miembro del equipo.
 */
@ApiTags('Document folders')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller()
export class DocumentFolderController {
  constructor(
    private readonly folders: DocumentFolderService,
    private readonly filePermissions: FilePermissionsService,
  ) {}

  @Get('projects/:projectId/document-folders')
  @ApiOperation({ summary: 'Listar las carpetas de documentos de un proyecto' })
  async listProjectFolders(@Param('projectId') projectId: string, @CurrentUser() user: AuthenticatedUser) {
    this.assertTeam(user);
    const tree = await this.folders.projectTree(projectId, user.organizationId!);
    return this.folders.list(tree);
  }

  @Post('projects/:projectId/document-folders')
  @ApiOperation({ summary: 'Crear una carpeta de documentos en un proyecto (nace oculta para el cliente)' })
  async createProjectFolder(
    @Param('projectId') projectId: string,
    @Body() dto: CreateDocumentFolderDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    this.assertTeam(user);
    const tree = await this.folders.projectTree(projectId, user.organizationId!);
    await this.assertManager(user, tree);
    return this.folders.create(tree, dto, user.id);
  }

  @Get('clients/:clientId/document-folders')
  @ApiOperation({ summary: 'Listar las carpetas de documentos de un cliente' })
  async listClientFolders(@Param('clientId') clientId: string, @CurrentUser() user: AuthenticatedUser) {
    this.assertTeam(user);
    const tree = await this.folders.clientTree(clientId, user.organizationId!);
    return this.folders.list(tree);
  }

  @Post('clients/:clientId/document-folders')
  @ApiOperation({ summary: 'Crear una carpeta de documentos de un cliente (nace oculta para el cliente)' })
  async createClientFolder(
    @Param('clientId') clientId: string,
    @Body() dto: CreateDocumentFolderDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    this.assertTeam(user);
    const tree = await this.folders.clientTree(clientId, user.organizationId!);
    await this.assertManager(user, tree);
    return this.folders.create(tree, dto, user.id);
  }

  @Patch('document-folders/:folderId')
  @ApiOperation({ summary: 'Renombrar, mover (parentId null = raíz) o mostrar/ocultar una carpeta' })
  async updateFolder(
    @Param('folderId') folderId: string,
    @Body() dto: UpdateDocumentFolderDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    this.assertTeam(user);
    const folder = await this.folders.findInOrg(folderId, user.organizationId!);
    await this.assertManager(user, folder);
    return this.folders.update(folder, dto, user.id);
  }

  @Delete('document-folders/:folderId')
  @ApiOperation({ summary: 'Borrar una carpeta vacía (soft delete)' })
  async deleteFolder(@Param('folderId') folderId: string, @CurrentUser() user: AuthenticatedUser) {
    this.assertTeam(user);
    const folder = await this.folders.findInOrg(folderId, user.organizationId!);
    await this.assertManager(user, folder);
    return this.folders.softDelete(folder, user.id);
  }

  @Patch('documents/:fileId/folder')
  @ApiOperation({ summary: 'Mover un documento a una carpeta de su árbol (folderId null = raíz)' })
  async moveDocument(
    @Param('fileId') fileId: string,
    @Body() dto: MoveDocumentFolderDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    this.assertTeam(user);
    const document = await this.folders.findDocumentInOrg(fileId, user.organizationId!);
    await this.assertManager(user, document);
    return this.folders.moveDocument(document, dto.folderId, user.id);
  }

  @Get('projects/:projectId/document-tree')
  @ApiOperation({ summary: 'Árbol completo de documentos de un proyecto: carpetas y documentos, sin límite de filas' })
  async projectDocumentTree(@Param('projectId') projectId: string, @CurrentUser() user: AuthenticatedUser) {
    this.assertTeam(user);
    const tree = await this.folders.projectTree(projectId, user.organizationId!);
    return this.folders.listTree(tree);
  }

  @Get('clients/:clientId/document-tree')
  @ApiOperation({ summary: 'Árbol completo de documentos de un cliente: carpetas y documentos, sin límite de filas' })
  async clientDocumentTree(@Param('clientId') clientId: string, @CurrentUser() user: AuthenticatedUser) {
    this.assertTeam(user);
    const tree = await this.folders.clientTree(clientId, user.organizationId!);
    return this.folders.listTree(tree);
  }

  /**
   * DOC-R4: misma regla que `ticket.controller.ts` (contadores) para separar al equipo del portal.
   * Sin organización en la sesión tampoco sigue: los filtros por `organizationId` quedarían vacíos (DOC-R6).
   */
  private assertTeam(user: AuthenticatedUser) {
    if (user.clientId || !user.roleName || user.roleName === 'Cliente' || !user.organizationId) {
      throw new AppException('Las carpetas las gestiona solo el equipo', 'FORBIDDEN', 403);
    }
  }

  /** DOC-R5: en un proyecto gestiona el responsable, un Owner o un Project Manager. */
  private async assertManager(user: AuthenticatedUser, tree: DocumentTree) {
    if (!tree.projectId) return; // árbol de cliente: ya lo cubren assertTeam y el chequeo de org
    const allowed = await this.filePermissions.canManageProjectDocument(user.id, tree.projectId);
    if (!allowed) {
      throw new AppException(
        'Solo el responsable del proyecto, Owners y Project Managers pueden gestionar sus carpetas',
        'FORBIDDEN',
        403,
        { projectId: tree.projectId },
      );
    }
  }
}
