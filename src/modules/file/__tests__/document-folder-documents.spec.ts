import { Logger } from '@nestjs/common';
import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { PrismaService } from '../../../database/prisma.service';
import { AppException } from '../../../common/filters/app-exception';
import { DocumentFolderService, DocumentTree } from '../document-folder.service';
import { FileService } from '../file.service';

/**
 * documentos-carpetas T4 — documentos dentro del árbol en `DocumentFolderService`: mover un
 * documento de carpeta (DOC-R15) y listar el árbol completo del equipo (DOC-R18). Un documento de
 * proyecto puede tener una cadena de versiones vieja (`parentFileId`): el equipo ve la primera
 * fila y el portal la última, así que toda la cadena comparte la carpeta (`moveDocument` y
 * `FileService.createVersion`).
 *
 * Prisma mockeado (nunca toca DATABASE_URL). Carpetas de la organización `org-1`: `f1` y `f1b`
 * del proyecto `p1`, `fc` del cliente `c1`.
 */
describe('DocumentFolderService — documentos en el árbol', () => {
  const ORG = 'org-1';
  const USER = 'user-1';
  const PROJECT_TREE: DocumentTree = { organizationId: ORG, projectId: 'p1', clientId: null };
  const CLIENT_TREE: DocumentTree = { organizationId: ORG, projectId: null, clientId: 'c1' };

  const PROJECT_FOLDERS = [
    { id: 'f1', parentId: null, name: 'Planos' },
    { id: 'f1b', parentId: 'f1', name: 'Cortes' },
  ];
  const ELSEWHERE: Record<string, object> = { fc: { id: 'fc' } };

  const projectDoc = { id: 'd1', organizationId: ORG, projectId: 'p1', clientId: null, folderId: null };
  const clientDoc = { id: 'd2', organizationId: ORG, projectId: null, clientId: 'c1', folderId: 'fc' };

  let prisma: DeepMockProxy<PrismaService>;
  let service: DocumentFolderService;
  let log: jest.SpyInstance;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    service = new DocumentFolderService(prisma);
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    prisma.documentFolder.findMany.mockImplementation(((args: { where: { projectId?: string } }) =>
      Promise.resolve(args.where.projectId === 'p1' ? PROJECT_FOLDERS : [])) as never);
    prisma.documentFolder.findFirst.mockImplementation(((args: { where: { id: string } }) =>
      Promise.resolve(ELSEWHERE[args.where.id] ?? null)) as never);
    prisma.file.findMany.mockResolvedValue([] as never);
    prisma.file.updateMany.mockResolvedValue({ count: 1 } as never);
  });

  afterEach(() => {
    log.mockRestore();
  });

  async function rejection(promise: Promise<unknown>): Promise<AppException> {
    try {
      await promise;
    } catch (e) {
      return e as AppException;
    }
    throw new Error('se esperaba un rechazo');
  }

  /** Lo que el árbol cuenta como documento: ni adjuntos de tareas, chats o comentarios, ni versiones viejas. */
  const DOCUMENT_FILTER = { parentFileId: null, taskId: null, messageId: null, commentId: null };

  describe('findDocumentInOrg', () => {
    it('[DOC-R6] busca el documento en la organización del usuario, sin borrados ni adjuntos', async () => {
      prisma.file.findFirst.mockResolvedValue(projectDoc as never);

      await expect(service.findDocumentInOrg('d1', ORG)).resolves.toEqual(projectDoc);

      expect(prisma.file.findFirst.mock.calls[0][0]!.where).toEqual({
        id: 'd1',
        organizationId: ORG,
        deletedAt: null,
        ...DOCUMENT_FILTER,
        OR: [{ projectId: { not: null } }, { clientId: { not: null } }],
      });
    });

    it('[DOC-R6] un documento de otra organización, borrado, inexistente o que es un adjunto responde 404', async () => {
      prisma.file.findFirst.mockResolvedValue(null as never);

      const error = await rejection(service.findDocumentInOrg('d9', ORG));

      expect(error).toBeInstanceOf(AppException);
      expect(error).toMatchObject({ statusCode: 404, code: 'DOCUMENT_NOT_FOUND', message: 'Documento no encontrado' });
    });
  });

  describe('moveDocument', () => {
    it('[DOC-R15] mover un documento a una carpeta de su árbol guarda esa carpeta y nada más', async () => {
      const moved = await service.moveDocument(projectDoc, 'f1b', USER);

      expect(prisma.file.updateMany).toHaveBeenCalledTimes(1);
      expect(prisma.file.updateMany.mock.calls[0][0]).toEqual({ where: { id: { in: ['d1'] } }, data: { folderId: 'f1b' } });
      expect(prisma.file.update).not.toHaveBeenCalled();
      expect(moved).toEqual({ ...projectDoc, folderId: 'f1b' });
      expect(log).toHaveBeenCalledWith('Document d1 moved to folder f1b in project p1 by user user-1');
    });

    it('[DOC-R15] mover un documento a la raíz (folderId null) guarda folderId null sin consultar carpetas', async () => {
      const moved = await service.moveDocument(clientDoc, null, USER);

      expect(prisma.documentFolder.findMany).not.toHaveBeenCalled();
      expect(prisma.documentFolder.findFirst).not.toHaveBeenCalled();
      expect(prisma.file.updateMany.mock.calls[0][0]).toEqual({ where: { id: { in: ['d2'] } }, data: { folderId: null } });
      expect(moved).toMatchObject({ id: 'd2', folderId: null });
      expect(log).toHaveBeenCalledWith('Document d2 moved to folder root in client c1 by user user-1');
    });

    it('[DOC-R15] mover un documento versionado mueve toda su cadena de versiones en una sola escritura', async () => {
      // d1 ← v2 ← v3 (cada versión apunta a la anterior con parentFileId).
      const children: Record<string, { id: string }[]> = { d1: [{ id: 'v2' }], v2: [{ id: 'v3' }] };
      prisma.file.findMany.mockImplementation(((args: { where: { parentFileId: { in: string[] } } }) =>
        Promise.resolve(args.where.parentFileId.in.flatMap((id) => children[id] ?? []))) as never);

      await service.moveDocument(projectDoc, 'f1', USER);

      expect(prisma.file.findMany.mock.calls[0][0]).toEqual({
        where: { parentFileId: { in: ['d1'] }, organizationId: ORG },
        select: { id: true },
      });
      expect(prisma.file.updateMany).toHaveBeenCalledTimes(1);
      expect(prisma.file.updateMany.mock.calls[0][0]).toEqual({
        where: { id: { in: ['d1', 'v2', 'v3'] } },
        data: { folderId: 'f1' },
      });
      expect(prisma.file.update).not.toHaveBeenCalled();
    });

    it('[DOC-R15] una cadena de versiones con un ciclo (datos corruptos) termina y mueve cada fila una vez', async () => {
      const children: Record<string, { id: string }[]> = { d1: [{ id: 'v2' }], v2: [{ id: 'd1' }] };
      prisma.file.findMany.mockImplementation(((args: { where: { parentFileId: { in: string[] } } }) =>
        Promise.resolve(args.where.parentFileId.in.flatMap((id) => children[id] ?? []))) as never);

      await service.moveDocument(projectDoc, null, USER);

      expect(prisma.file.updateMany.mock.calls[0][0]).toEqual({ where: { id: { in: ['d1', 'v2'] } }, data: { folderId: null } });
    });

    it('[DOC-R7] mover un documento a una carpeta de otro árbol se rechaza con 400 FOLDER_OTHER_TREE y no escribe', async () => {
      const error = await rejection(service.moveDocument(projectDoc, 'fc', USER));

      expect(error).toMatchObject({
        statusCode: 400,
        code: 'FOLDER_OTHER_TREE',
        message: 'La carpeta no pertenece a este proyecto o cliente',
      });
      expect(prisma.file.update).not.toHaveBeenCalled();
      expect(prisma.file.updateMany).not.toHaveBeenCalled();
    });

    it('[DOC-R15] una carpeta destino inexistente, borrada o de otra organización responde 404 y no escribe', async () => {
      const error = await rejection(service.moveDocument(clientDoc, 'f-otra-org', USER));

      expect(error).toMatchObject({ statusCode: 404, code: 'FOLDER_NOT_FOUND' });
      expect(prisma.documentFolder.findFirst.mock.calls[0][0]!.where).toEqual({ id: 'f-otra-org', organizationId: ORG, deletedAt: null });
      expect(prisma.file.update).not.toHaveBeenCalled();
    });
  });

  describe('FileService.createVersion', () => {
    it('[DOC-R15] una versión nueva hereda la carpeta del documento, como hereda su visibilidad', async () => {
      const storage = { upload: jest.fn().mockResolvedValue('ok') };
      const events = { emit: jest.fn() };
      const files = new FileService(prisma, storage as never, events as never);
      // Cabeza de la cadena: d1 (v1), dentro de la carpeta oculta h1.
      prisma.file.findUnique.mockResolvedValue({
        id: 'd1', projectId: 'p1', documentCategory: null, clientVisible: true, version: 1, folderId: 'h1',
      } as never);
      prisma.file.findFirst.mockResolvedValue(null as never);
      prisma.file.create.mockImplementation(((args: { data: object }) => Promise.resolve({ id: 'v2', ...args.data })) as never);

      await files.createVersion('d1', {
        organizationId: ORG, uploadedById: USER, originalName: 'plano-v2.pdf', mimeType: 'application/pdf', size: 10, buffer: Buffer.from('x'),
      });

      expect(prisma.file.create).toHaveBeenCalledTimes(1);
      expect(prisma.file.create.mock.calls[0][0].data).toMatchObject({
        projectId: 'p1',
        parentFileId: 'd1',
        version: 2,
        clientVisible: true,
        folderId: 'h1',
      });
    });
  });

  describe('listTree', () => {
    const FOLDER_ROWS = [{ id: 'f1', parentId: null, name: 'Planos', clientVisible: true }];
    const DOCUMENT_ROWS = [{ id: 'd1', folderId: 'f1' }, { id: 'd3', folderId: null }];

    beforeEach(() => {
      prisma.documentFolder.findMany.mockResolvedValue(FOLDER_ROWS as never);
      prisma.file.findMany.mockResolvedValue(DOCUMENT_ROWS as never);
    });

    it('[DOC-R18] devuelve las carpetas y los documentos no borrados del árbol del proyecto, sin adjuntos ni límite de filas', async () => {
      const result = await service.listTree(PROJECT_TREE);

      expect(result).toEqual({ folders: FOLDER_ROWS, documents: DOCUMENT_ROWS });

      const folderQuery = prisma.documentFolder.findMany.mock.calls[0][0]!;
      expect(folderQuery.where).toEqual({ organizationId: ORG, projectId: 'p1', deletedAt: null });
      expect(folderQuery.select).toMatchObject({ id: true, name: true, parentId: true, clientVisible: true });

      const documentQuery = prisma.file.findMany.mock.calls[0][0]!;
      expect(documentQuery.where).toEqual({ organizationId: ORG, projectId: 'p1', deletedAt: null, ...DOCUMENT_FILTER });
      expect(documentQuery).not.toHaveProperty('take');
      expect(documentQuery).not.toHaveProperty('skip');
    });

    it('[DOC-R18] en el árbol de un cliente filtra por el cliente, sin adjuntos ni límite de filas', async () => {
      await service.listTree(CLIENT_TREE);

      expect(prisma.documentFolder.findMany.mock.calls[0][0]!.where).toEqual({ organizationId: ORG, clientId: 'c1', deletedAt: null });
      const documentQuery = prisma.file.findMany.mock.calls[0][0]!;
      expect(documentQuery.where).toEqual({ organizationId: ORG, clientId: 'c1', deletedAt: null, ...DOCUMENT_FILTER });
      expect(documentQuery).not.toHaveProperty('take');
    });

    it('[DOC-R16] un documento sin carpeta, como los que existían antes de las carpetas, sale en la raíz del árbol del equipo', async () => {
      const result = await service.listTree(PROJECT_TREE);

      // La raíz es `folderId` null: el árbol no filtra por carpeta, así que los documentos viejos siguen en él.
      expect(result.documents).toContainEqual({ id: 'd3', folderId: null });
      expect(prisma.file.findMany.mock.calls[0][0]!.where).not.toHaveProperty('folderId');
    });

    it('[DOC-R18] cada documento trae su carpeta', async () => {
      await service.listTree(PROJECT_TREE);

      const documentQuery = prisma.file.findMany.mock.calls[0][0]!;
      // `include` devuelve todas las columnas del archivo, `folderId` incluida.
      expect(documentQuery).not.toHaveProperty('select');
      expect(documentQuery.include).toMatchObject({ uploadedBy: { select: { id: true, name: true, email: true } } });
    });
  });
});
