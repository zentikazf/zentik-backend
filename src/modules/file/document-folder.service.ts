import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AppException, ProjectNotFoundException } from '../../common/filters/app-exception';

/**
 * Un árbol de documentos: el de un proyecto o el de un cliente. Exactamente uno de
 * `projectId` / `clientId` tiene valor; lo garantiza este servicio, porque las carpetas
 * solo nacen desde `projectTree` o `clientTree`.
 */
export interface DocumentTree {
  organizationId: string;
  projectId: string | null;
  clientId: string | null;
}

/** Una carpeta no borrada, con lo que hace falta para validar cambios sobre ella. */
export interface FolderRecord extends DocumentTree {
  id: string;
  parentId: string | null;
  name: string;
  clientVisible: boolean;
}

/** Un documento no borrado del árbol de un proyecto o de un cliente, con su carpeta. */
export interface DocumentRecord extends DocumentTree {
  id: string;
  folderId: string | null;
}

type TreeNode = { id: string; parentId: string | null; name: string };

/** DOC-R10: una carpeta en la raíz es nivel 1; ninguna puede quedar más abajo que el 5. */
const MAX_FOLDER_DEPTH = 5;
/** DOC-R9: mismo largo que la columna `name` (VarChar(120)). */
const MAX_FOLDER_NAME_LENGTH = 120;

const FOLDER_SELECT = {
  id: true,
  organizationId: true,
  projectId: true,
  clientId: true,
  parentId: true,
  name: true,
  clientVisible: true,
  createdAt: true,
  updatedAt: true,
} as const;

/**
 * Lo que el árbol cuenta como documento (DOC-R18): sin adjuntos de tareas, chats ni comentarios, y
 * solo la primera fila de una cadena de versiones vieja, como el listado de documentos del equipo
 * (`FileService.listByProject` y `listByClient` filtran `parentFileId: null`).
 */
const DOCUMENTS_ONLY = { parentFileId: null, taskId: null, messageId: null, commentId: null } as const;

/**
 * documentos-carpetas: carpetas en árbol para los documentos de un proyecto o de un cliente.
 *
 * Cada árbol es chico (decenas de carpetas), así que las reglas de profundidad, ciclo y
 * unicidad se calculan en memoria sobre una sola consulta con todas las carpetas no
 * borradas del árbol. Los permisos (equipo, organización, gestor) los decide el controller
 * antes de llamar acá.
 */
@Injectable()
export class DocumentFolderService {
  private readonly logger = new Logger(DocumentFolderService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** DOC-R6: el proyecto tiene que ser de la organización del usuario; si no, 404. */
  async projectTree(projectId: string, organizationId: string): Promise<DocumentTree> {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, organizationId },
      select: { id: true },
    });
    if (!project) throw new ProjectNotFoundException(projectId);
    return { organizationId, projectId, clientId: null };
  }

  /** DOC-R6: el cliente tiene que ser de la organización del usuario; si no, 404. */
  async clientTree(clientId: string, organizationId: string): Promise<DocumentTree> {
    const client = await this.prisma.client.findFirst({
      where: { id: clientId, organizationId },
      select: { id: true },
    });
    if (!client) {
      throw new AppException('Cliente no encontrado en esta organizacion', 'CLIENT_NOT_FOUND', 404, { clientId });
    }
    return { organizationId, projectId: null, clientId };
  }

  /** DOC-R6: una carpeta de otra organización, borrada o inexistente responde el mismo 404. */
  async findInOrg(folderId: string, organizationId: string): Promise<FolderRecord> {
    const folder = await this.prisma.documentFolder.findFirst({
      where: { id: folderId, organizationId, deletedAt: null },
      select: {
        id: true,
        organizationId: true,
        projectId: true,
        clientId: true,
        parentId: true,
        name: true,
        clientVisible: true,
      },
    });
    if (!folder) throw this.folderNotFound(folderId);
    return folder;
  }

  /** DOC-R6: un documento de otra organización, borrado, inexistente o que es un adjunto responde el mismo 404. */
  async findDocumentInOrg(fileId: string, organizationId: string): Promise<DocumentRecord> {
    const document = await this.prisma.file.findFirst({
      where: {
        id: fileId,
        organizationId,
        deletedAt: null,
        ...DOCUMENTS_ONLY,
        OR: [{ projectId: { not: null } }, { clientId: { not: null } }],
      },
      select: { id: true, organizationId: true, projectId: true, clientId: true, folderId: true },
    });
    if (!document) throw new AppException('Documento no encontrado', 'DOCUMENT_NOT_FOUND', 404, { fileId });
    return document;
  }

  /** Las carpetas no borradas de un árbol, con su padre y su marca de visibilidad. */
  async list(tree: DocumentTree) {
    return this.prisma.documentFolder.findMany({
      where: this.treeWhere(tree),
      select: FOLDER_SELECT,
      orderBy: { name: 'asc' },
    });
  }

  /**
   * DOC-R18: el árbol completo para el equipo, sin límite de filas. Los documentos traen lo mismo
   * que el listado de documentos del equipo (uploader y últimas descargas) más su `folderId`.
   */
  async listTree(tree: DocumentTree) {
    const [folders, documents] = await Promise.all([
      this.list(tree),
      this.prisma.file.findMany({
        where: { ...this.treeWhere(tree), ...DOCUMENTS_ONLY },
        include: {
          uploadedBy: { select: { id: true, name: true, email: true } },
          downloadEvents: {
            select: { id: true, downloadedAt: true, user: { select: { id: true, name: true } } },
            orderBy: { downloadedAt: 'desc' },
            take: 5,
          },
          _count: { select: { downloadEvents: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return { folders, documents };
  }

  /** DOC-R7 y DOC-R14: la carpeta donde va un documento tiene que ser de su mismo árbol. */
  async assertFolderInTree(folderId: string, tree: DocumentTree): Promise<void> {
    await this.assertInTree(folderId, tree, await this.loadTree(tree));
  }

  /**
   * DOC-R15: mover un documento a una carpeta de su árbol (DOC-R7), o a la raíz con `null`.
   *
   * Un documento de proyecto puede tener una cadena de versiones vieja (`parentFileId`): el equipo
   * mueve la primera fila y el portal lista y descarga la última. La carpeta cambia en toda la
   * cadena, en una sola escritura, para que ninguna versión quede fuera de una carpeta oculta.
   */
  async moveDocument(document: DocumentRecord, folderId: string | null, userId: string) {
    if (folderId) await this.assertFolderInTree(folderId, document);

    const ids = await this.versionChainIds(document);
    await this.prisma.file.updateMany({ where: { id: { in: ids } }, data: { folderId } });

    this.logger.log(
      `Document ${document.id} moved to folder ${folderId ?? 'root'} in ${this.treeLabel(document)} by user ${userId}`,
    );
    return { ...document, folderId };
  }

  /** DOC-R1, DOC-R2, DOC-R3, DOC-R7 a DOC-R10. */
  async create(tree: DocumentTree, input: { name: string; parentId?: string | null }, userId: string) {
    const name = this.normalizeName(input.name);
    const parentId = input.parentId ?? null;
    const folders = await this.loadTree(tree);

    if (parentId) {
      await this.assertInTree(parentId, tree, folders);
      if (this.levelOf(parentId, folders) + 1 > MAX_FOLDER_DEPTH) throw this.tooDeep();
    }
    this.assertNameFree(name, parentId, folders, null);

    const folder = await this.prisma.documentFolder.create({
      data: {
        organizationId: tree.organizationId,
        projectId: tree.projectId,
        clientId: tree.clientId,
        parentId,
        name,
        clientVisible: false, // DOC-R3: nace oculta
        createdById: userId,
      },
      select: FOLDER_SELECT,
    });

    this.logger.log(`Document folder ${folder.id} created in ${this.treeLabel(tree)} by user ${userId}`);
    return folder;
  }

  /**
   * Renombrar (DOC-R8, DOC-R9, DOC-R11), mover con `parentId` (`null` = raíz; DOC-R7, DOC-R10,
   * DOC-R12, DOC-R13) y mostrar u ocultar (DOC-R17). Solo escribe los campos pedidos: las
   * subcarpetas y documentos siguen colgando de la carpeta, y sus marcas no cambian.
   */
  async update(
    folder: FolderRecord,
    changes: { name?: string | null; parentId?: string | null; clientVisible?: boolean },
    userId: string,
  ) {
    const data: { name?: string; parentId?: string | null; clientVisible?: boolean } = {};

    if (changes.name !== undefined) data.name = this.normalizeName(changes.name);
    if (changes.parentId !== undefined) data.parentId = changes.parentId;
    if (changes.clientVisible !== undefined) data.clientVisible = changes.clientVisible;

    if (Object.keys(data).length === 0) {
      throw new AppException('Sin cambios para aplicar', 'NO_CHANGES', 400);
    }

    if (data.name !== undefined || data.parentId !== undefined) {
      const folders = await this.loadTree(folder);
      const parentId = data.parentId !== undefined ? data.parentId : folder.parentId;

      if (data.parentId) {
        await this.assertInTree(data.parentId, folder, folders);
        if (this.isSelfOrDescendant(data.parentId, folder.id, folders)) {
          throw new AppException('No es posible mover una carpeta dentro de sí misma', 'FOLDER_CYCLE', 400, {
            folderId: folder.id,
            parentId: data.parentId,
          });
        }
      }
      if (data.parentId !== undefined) {
        const destinationLevel = data.parentId ? this.levelOf(data.parentId, folders) : 0;
        if (destinationLevel + this.heightOf(folder.id, folders) > MAX_FOLDER_DEPTH) throw this.tooDeep();
      }
      // La unicidad vale para el par final (nombre, padre): un rename o un move que deje dos
      // hermanas con el mismo nombre se rechaza igual (DOC-R8).
      this.assertNameFree(data.name ?? folder.name, parentId, folders, folder.id);
    }

    const updated = await this.prisma.documentFolder.update({
      where: { id: folder.id },
      data,
      select: FOLDER_SELECT,
    });

    const tree = this.treeLabel(folder);
    if (data.name !== undefined) {
      this.logger.log(`Document folder ${folder.id} renamed in ${tree} by user ${userId}`);
    }
    if (data.parentId !== undefined) {
      this.logger.log(`Document folder ${folder.id} moved to ${data.parentId ?? 'root'} in ${tree} by user ${userId}`);
    }
    if (data.clientVisible !== undefined) {
      const action = data.clientVisible ? 'shown to' : 'hidden from';
      this.logger.log(`Document folder ${folder.id} ${action} client in ${tree} by user ${userId}`);
    }
    return updated;
  }

  /** DOC-R23 y DOC-R24: baja lógica, solo si no tiene subcarpetas ni documentos no borrados. */
  async softDelete(folder: FolderRecord, userId: string) {
    const [subfolders, documents] = await Promise.all([
      this.prisma.documentFolder.count({ where: { parentId: folder.id, deletedAt: null } }),
      this.prisma.file.count({ where: { folderId: folder.id, deletedAt: null } }),
    ]);

    if (subfolders > 0 || documents > 0) {
      throw new AppException(
        'La carpeta tiene contenido. Mové o borrá lo que tiene adentro antes de borrarla.',
        'FOLDER_NOT_EMPTY',
        409,
        { folderId: folder.id, subfolders, documents },
      );
    }

    await this.prisma.documentFolder.update({
      where: { id: folder.id },
      data: { deletedAt: new Date(), deletedById: userId },
    });

    this.logger.log(`Document folder ${folder.id} soft-deleted in ${this.treeLabel(folder)} by user ${userId}`);
    return { deleted: true };
  }

  // ==========================================================================
  // Reglas del árbol
  // ==========================================================================

  private treeWhere(tree: DocumentTree) {
    return tree.projectId
      ? { organizationId: tree.organizationId, projectId: tree.projectId, deletedAt: null }
      : { organizationId: tree.organizationId, clientId: tree.clientId, deletedAt: null };
  }

  private treeLabel(tree: DocumentTree): string {
    return tree.projectId ? `project ${tree.projectId}` : `client ${tree.clientId}`;
  }

  private loadTree(tree: DocumentTree): Promise<TreeNode[]> {
    return this.prisma.documentFolder.findMany({
      where: this.treeWhere(tree),
      select: { id: true, parentId: true, name: true },
    });
  }

  /** DOC-R9: el nombre se guarda sin espacios al borde y con 1 a 120 caracteres. */
  private normalizeName(raw: string | null | undefined): string {
    const name = typeof raw === 'string' ? raw.trim() : '';
    if (!name || name.length > MAX_FOLDER_NAME_LENGTH) {
      throw new AppException(
        `El nombre de la carpeta debe tener entre 1 y ${MAX_FOLDER_NAME_LENGTH} caracteres`,
        'FOLDER_NAME_INVALID',
        400,
      );
    }
    return name;
  }

  /**
   * La carpeta destino tiene que ser del mismo árbol. Si no está entre las del árbol, se
   * distingue: de otra organización, borrada o inexistente → 404 (DOC-R6, sin revelar que
   * existe); de otro árbol de la misma organización → 400 FOLDER_OTHER_TREE (DOC-R7).
   */
  private async assertInTree(folderId: string, tree: DocumentTree, folders: TreeNode[]) {
    if (folders.some((f) => f.id === folderId)) return;

    const elsewhere = await this.prisma.documentFolder.findFirst({
      where: { id: folderId, organizationId: tree.organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!elsewhere) throw this.folderNotFound(folderId);
    throw new AppException('La carpeta no pertenece a este proyecto o cliente', 'FOLDER_OTHER_TREE', 400, { folderId });
  }

  /** DOC-R8: trim y sin mayúsculas, entre las hermanas no borradas (sin contarse a sí misma). */
  private assertNameFree(name: string, parentId: string | null, folders: TreeNode[], selfId: string | null) {
    const key = name.toLowerCase();
    const taken = folders.some(
      (f) => f.id !== selfId && f.parentId === parentId && f.name.trim().toLowerCase() === key,
    );
    if (taken) {
      throw new AppException('Ya existe una carpeta con ese nombre en este lugar', 'FOLDER_NAME_TAKEN', 409, {
        name,
        parentId,
      });
    }
  }

  /** Nivel de una carpeta: 1 en la raíz. El tope de vueltas corta un ciclo en datos corruptos. */
  private levelOf(folderId: string, folders: TreeNode[]): number {
    const byId = new Map(folders.map((f) => [f.id, f]));
    let level = 0;
    for (let current = byId.get(folderId); current && level <= folders.length; level++) {
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return level;
  }

  /** Altura del subárbol: 1 para una carpeta sin subcarpetas. */
  private heightOf(folderId: string, folders: TreeNode[], depth = 0): number {
    if (depth > folders.length) return depth; // ciclo en datos corruptos
    const children = folders.filter((f) => f.parentId === folderId);
    return 1 + Math.max(0, ...children.map((c) => this.heightOf(c.id, folders, depth + 1)));
  }

  /** DOC-R13: subir desde el destino hasta la raíz; si pasa por la carpeta movida, es un ciclo. */
  private isSelfOrDescendant(candidateId: string, folderId: string, folders: TreeNode[]): boolean {
    const byId = new Map(folders.map((f) => [f.id, f]));
    let current = byId.get(candidateId);
    for (let steps = 0; current && steps <= folders.length; steps++) {
      if (current.id === folderId) return true;
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return false;
  }

  /**
   * La primera fila de un documento y todas sus versiones, bajando por `parentFileId` como
   * `FileService.listVersions`. Las ya visitadas se saltean: un ciclo en datos corruptos termina.
   */
  private async versionChainIds(document: DocumentRecord): Promise<string[]> {
    const ids = [document.id];
    const seen = new Set(ids);
    let frontier = [document.id];
    while (frontier.length > 0) {
      const next = await this.prisma.file.findMany({
        where: { parentFileId: { in: frontier }, organizationId: document.organizationId },
        select: { id: true },
      });
      frontier = next.map((f) => f.id).filter((id) => !seen.has(id));
      for (const id of frontier) {
        seen.add(id);
        ids.push(id);
      }
    }
    return ids;
  }

  private folderNotFound(folderId: string) {
    return new AppException('La carpeta no existe', 'FOLDER_NOT_FOUND', 404, { folderId });
  }

  private tooDeep() {
    return new AppException('Se permiten hasta 5 niveles de carpetas', 'FOLDER_TOO_DEEP', 400, {
      maxDepth: MAX_FOLDER_DEPTH,
    });
  }
}
