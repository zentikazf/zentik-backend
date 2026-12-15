import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { PrismaService } from '../../../database/prisma.service';
import { AppException } from '../../../common/filters/app-exception';
import { DocumentFolderService, DocumentTree, FolderRecord } from '../document-folder.service';

/**
 * documentos-carpetas T3 — reglas del árbol de carpetas en `DocumentFolderService`.
 *
 * Prisma mockeado (nunca toca DATABASE_URL). Cada caso asserta lo que el requisito nombra:
 * status, código y mensaje del rechazo, y qué se escribe (o que NO se escribe nada).
 *
 * Árbol del proyecto `p1` que usan los casos de profundidad, ciclo y movimiento:
 *
 *   n1 (nivel 1) → n2 (2) → n3 (3) → n4 (4) → n5 (5)
 *   g1 (nivel 1) → g2 (2)                      ← subárbol de altura 2
 *   Contratos (nivel 1)
 */
describe('DocumentFolderService', () => {
  const ORG = 'org-1';
  const USER = 'user-1';
  const PROJECT_TREE: DocumentTree = { organizationId: ORG, projectId: 'p1', clientId: null };
  const CLIENT_TREE: DocumentTree = { organizationId: ORG, projectId: null, clientId: 'c1' };

  const node = (id: string, parentId: string | null, name = id) => ({ id, parentId, name });
  const PROJECT_FOLDERS = [
    node('n1', null),
    node('n2', 'n1'),
    node('n3', 'n2'),
    node('n4', 'n3'),
    node('n5', 'n4'),
    node('g1', null),
    node('g2', 'g1'),
    node('k1', null, 'Contratos'),
  ];

  const record = (id: string, parentId: string | null, name = id, tree = PROJECT_TREE): FolderRecord => ({
    id,
    parentId,
    name,
    clientVisible: false,
    ...tree,
  });

  let prisma: DeepMockProxy<PrismaService>;
  let service: DocumentFolderService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    service = new DocumentFolderService(prisma);
    prisma.documentFolder.findMany.mockResolvedValue(PROJECT_FOLDERS as never);
    prisma.documentFolder.create.mockImplementation(((args: { data: object }) =>
      Promise.resolve({ id: 'nuevo', ...args.data })) as never);
    prisma.documentFolder.update.mockImplementation(((args: { where: { id: string }; data: object }) =>
      Promise.resolve({ id: args.where.id, ...args.data })) as never);
  });

  async function rejection(promise: Promise<unknown>): Promise<AppException> {
    try {
      await promise;
    } catch (e) {
      return e as AppException;
    }
    throw new Error('se esperaba un rechazo');
  }

  function expectNoWrites() {
    expect(prisma.documentFolder.create).not.toHaveBeenCalled();
    expect(prisma.documentFolder.update).not.toHaveBeenCalled();
    expect(prisma.documentFolder.updateMany).not.toHaveBeenCalled();
    expect(prisma.file.update).not.toHaveBeenCalled();
    expect(prisma.file.updateMany).not.toHaveBeenCalled();
  }

  describe('create', () => {
    it('[DOC-R1] guarda la carpeta en la raíz del árbol del proyecto cuando no hay padre', async () => {
      await service.create(PROJECT_TREE, { name: '  Planos  ' }, USER);

      expect(prisma.documentFolder.create).toHaveBeenCalledTimes(1);
      expect(prisma.documentFolder.create.mock.calls[0][0].data).toEqual({
        organizationId: ORG,
        projectId: 'p1',
        clientId: null,
        parentId: null,
        name: 'Planos',
        clientVisible: false,
        createdById: USER,
      });
    });

    it('[DOC-R1] guarda la carpeta debajo del padre indicado, en el árbol del proyecto', async () => {
      await service.create(PROJECT_TREE, { name: 'Planos', parentId: 'n2' }, USER);

      expect(prisma.documentFolder.create.mock.calls[0][0].data).toMatchObject({
        projectId: 'p1',
        clientId: null,
        parentId: 'n2',
        name: 'Planos',
      });
      // El árbol se lee entero, sin las borradas.
      expect(prisma.documentFolder.findMany.mock.calls[0][0]!.where).toEqual({
        organizationId: ORG,
        projectId: 'p1',
        deletedAt: null,
      });
    });

    it('[DOC-R2] guarda la carpeta en el árbol del cliente, en la raíz o debajo del padre', async () => {
      prisma.documentFolder.findMany.mockResolvedValue([node('cf1', null)] as never);

      await service.create(CLIENT_TREE, { name: 'Facturas' }, USER);
      await service.create(CLIENT_TREE, { name: 'Marzo', parentId: 'cf1' }, USER);

      expect(prisma.documentFolder.create.mock.calls[0][0].data).toEqual({
        organizationId: ORG,
        projectId: null,
        clientId: 'c1',
        parentId: null,
        name: 'Facturas',
        clientVisible: false,
        createdById: USER,
      });
      expect(prisma.documentFolder.create.mock.calls[1][0].data).toMatchObject({
        clientId: 'c1',
        projectId: null,
        parentId: 'cf1',
        name: 'Marzo',
      });
      expect(prisma.documentFolder.findMany.mock.calls[0][0]!.where).toEqual({
        organizationId: ORG,
        clientId: 'c1',
        deletedAt: null,
      });
    });

    it('[DOC-R3] la carpeta nace oculta para el cliente', async () => {
      await service.create(PROJECT_TREE, { name: 'Planos' }, USER);

      expect(prisma.documentFolder.create.mock.calls[0][0].data).toMatchObject({ clientVisible: false });
    });

    it('[DOC-R6] un padre de otra organización (o inexistente) responde 404 y no crea nada', async () => {
      prisma.documentFolder.findFirst.mockResolvedValue(null as never);

      const err = await rejection(service.create(PROJECT_TREE, { name: 'Planos', parentId: 'ajena' }, USER));

      expect(err).toBeInstanceOf(AppException);
      expect(err.statusCode).toBe(404);
      expect(err.code).toBe('FOLDER_NOT_FOUND');
      expect(prisma.documentFolder.findFirst.mock.calls[0][0]!.where).toEqual({
        id: 'ajena',
        organizationId: ORG,
        deletedAt: null,
      });
      expectNoWrites();
    });

    it('[DOC-R7] un padre de otro árbol de la misma organización se rechaza con 400 FOLDER_OTHER_TREE', async () => {
      prisma.documentFolder.findFirst.mockResolvedValue({ id: 'de-otro-proyecto' } as never);

      const err = await rejection(service.create(PROJECT_TREE, { name: 'Planos', parentId: 'de-otro-proyecto' }, USER));

      expect(err).toBeInstanceOf(AppException);
      expect(err.statusCode).toBe(400);
      expect(err.code).toBe('FOLDER_OTHER_TREE');
      expect(err.message).toBe('La carpeta no pertenece a este proyecto o cliente');
      expectNoWrites();
    });

    it('[DOC-R8] un nombre repetido entre hermanas (sin espacios ni mayúsculas) se rechaza con 409', async () => {
      const err = await rejection(service.create(PROJECT_TREE, { name: '  CONTRATOS ' }, USER));

      expect(err).toBeInstanceOf(AppException);
      expect(err.statusCode).toBe(409);
      expect(err.code).toBe('FOLDER_NAME_TAKEN');
      expect(err.message).toBe('Ya existe una carpeta con ese nombre en este lugar');
      expectNoWrites();
    });

    it('[DOC-R8] el mismo nombre en otro lugar del árbol sí se acepta', async () => {
      await service.create(PROJECT_TREE, { name: 'Contratos', parentId: 'g1' }, USER);

      expect(prisma.documentFolder.create).toHaveBeenCalledTimes(1);
    });

    it('[DOC-R9] un nombre vacío después del trim se rechaza con 400 y no consulta ni escribe', async () => {
      const err = await rejection(service.create(PROJECT_TREE, { name: '   ' }, USER));

      expect(err).toBeInstanceOf(AppException);
      expect(err.statusCode).toBe(400);
      expect(err.code).toBe('FOLDER_NAME_INVALID');
      expect(prisma.documentFolder.findMany).not.toHaveBeenCalled();
      expectNoWrites();
    });

    it('[DOC-R9] un nombre de más de 120 caracteres se rechaza con 400; 120 justos se aceptan', async () => {
      const err = await rejection(service.create(PROJECT_TREE, { name: 'a'.repeat(121) }, USER));
      expect(err.statusCode).toBe(400);
      expect(err.code).toBe('FOLDER_NAME_INVALID');
      expectNoWrites();

      await service.create(PROJECT_TREE, { name: ` ${'b'.repeat(120)} ` }, USER);
      expect(prisma.documentFolder.create.mock.calls[0][0].data).toMatchObject({ name: 'b'.repeat(120) });
    });

    it('[DOC-R10] crear debajo de una carpeta de nivel 5 se rechaza con 400 FOLDER_TOO_DEEP', async () => {
      const err = await rejection(service.create(PROJECT_TREE, { name: 'Sexto', parentId: 'n5' }, USER));

      expect(err).toBeInstanceOf(AppException);
      expect(err.statusCode).toBe(400);
      expect(err.code).toBe('FOLDER_TOO_DEEP');
      expect(err.message).toBe('Se permiten hasta 5 niveles de carpetas');
      expectNoWrites();
    });

    it('[DOC-R10] crear debajo de una carpeta de nivel 4 (queda en nivel 5) se acepta', async () => {
      await service.create(PROJECT_TREE, { name: 'Quinto', parentId: 'n4' }, USER);

      expect(prisma.documentFolder.create.mock.calls[0][0].data).toMatchObject({ parentId: 'n4' });
    });
  });

  describe('update', () => {
    it('[DOC-R11] renombrar guarda solo el nombre nuevo: no toca padre, visibilidad ni contenido', async () => {
      await service.update(record('n2', 'n1'), { name: '  Nuevo nombre ' }, USER);

      expect(prisma.documentFolder.update).toHaveBeenCalledTimes(1);
      expect(prisma.documentFolder.update.mock.calls[0][0].where).toEqual({ id: 'n2' });
      expect(prisma.documentFolder.update.mock.calls[0][0].data).toEqual({ name: 'Nuevo nombre' });
      expect(prisma.documentFolder.updateMany).not.toHaveBeenCalled();
      expect(prisma.file.updateMany).not.toHaveBeenCalled();
    });

    it('[DOC-R8] renombrar a un nombre que ya tiene una hermana se rechaza con 409', async () => {
      const err = await rejection(service.update(record('g1', null), { name: 'contratos' }, USER));

      expect(err.statusCode).toBe(409);
      expect(err.code).toBe('FOLDER_NAME_TAKEN');
      expect(err.message).toBe('Ya existe una carpeta con ese nombre en este lugar');
      expectNoWrites();
    });

    it('[DOC-R8] renombrar cambiando solo mayúsculas de su propio nombre se acepta', async () => {
      await service.update(record('k1', null, 'Contratos'), { name: 'CONTRATOS' }, USER);

      expect(prisma.documentFolder.update.mock.calls[0][0].data).toEqual({ name: 'CONTRATOS' });
    });

    it('[DOC-R8] mover a un lugar donde una hermana ya tiene ese nombre se rechaza con 409', async () => {
      prisma.documentFolder.findMany.mockResolvedValue([...PROJECT_FOLDERS, node('x1', 'g1', 'Contratos')] as never);

      const err = await rejection(service.update(record('x1', 'g1', 'Contratos'), { parentId: null }, USER));

      expect(err.statusCode).toBe(409);
      expect(err.code).toBe('FOLDER_NAME_TAKEN');
      expectNoWrites();
    });

    it('[DOC-R9] renombrar a un nombre vacío o de más de 120 caracteres se rechaza con 400', async () => {
      const vacio = await rejection(service.update(record('n2', 'n1'), { name: ' ' }, USER));
      const largo = await rejection(service.update(record('n2', 'n1'), { name: 'x'.repeat(121) }, USER));

      expect(vacio.statusCode).toBe(400);
      expect(vacio.code).toBe('FOLDER_NAME_INVALID');
      expect(largo.statusCode).toBe(400);
      expect(largo.code).toBe('FOLDER_NAME_INVALID');
      expectNoWrites();
    });

    it('[DOC-R12] mover a otra carpeta del árbol guarda solo el padre nuevo y no toca el contenido', async () => {
      await service.update(record('g1', null), { parentId: 'n1' }, USER);

      expect(prisma.documentFolder.update).toHaveBeenCalledTimes(1);
      expect(prisma.documentFolder.update.mock.calls[0][0]).toMatchObject({
        where: { id: 'g1' },
        data: { parentId: 'n1' },
      });
      expect(prisma.documentFolder.update.mock.calls[0][0].data).toEqual({ parentId: 'n1' });
      // g2 (subcarpeta) y los documentos de adentro no se reescriben: siguen colgando de g1.
      expect(prisma.documentFolder.updateMany).not.toHaveBeenCalled();
      expect(prisma.file.update).not.toHaveBeenCalled();
      expect(prisma.file.updateMany).not.toHaveBeenCalled();
    });

    it('[DOC-R12] mover a la raíz (parentId null) guarda parentId null', async () => {
      await service.update(record('n3', 'n2'), { parentId: null }, USER);

      expect(prisma.documentFolder.update.mock.calls[0][0].data).toEqual({ parentId: null });
      expect(prisma.documentFolder.updateMany).not.toHaveBeenCalled();
    });

    it('[DOC-R7] mover dentro de una carpeta de otro árbol se rechaza con 400 FOLDER_OTHER_TREE', async () => {
      prisma.documentFolder.findFirst.mockResolvedValue({ id: 'de-un-cliente' } as never);

      const err = await rejection(service.update(record('g1', null), { parentId: 'de-un-cliente' }, USER));

      expect(err.statusCode).toBe(400);
      expect(err.code).toBe('FOLDER_OTHER_TREE');
      expect(err.message).toBe('La carpeta no pertenece a este proyecto o cliente');
      expectNoWrites();
    });

    it('[DOC-R13] mover una carpeta dentro de sí misma se rechaza con 400 FOLDER_CYCLE', async () => {
      const err = await rejection(service.update(record('n2', 'n1'), { parentId: 'n2' }, USER));

      expect(err).toBeInstanceOf(AppException);
      expect(err.statusCode).toBe(400);
      expect(err.code).toBe('FOLDER_CYCLE');
      expect(err.message).toBe('No es posible mover una carpeta dentro de sí misma');
      expectNoWrites();
    });

    it('[DOC-R13] mover una carpeta dentro de una descendiente se rechaza con 400 FOLDER_CYCLE', async () => {
      const err = await rejection(service.update(record('n2', 'n1'), { parentId: 'n4' }, USER));

      expect(err.statusCode).toBe(400);
      expect(err.code).toBe('FOLDER_CYCLE');
      expect(err.message).toBe('No es posible mover una carpeta dentro de sí misma');
      expectNoWrites();
    });

    it('[DOC-R10] mover un subárbol de altura 2 debajo de una carpeta de nivel 4 se rechaza (quedaría en 6)', async () => {
      const err = await rejection(service.update(record('g1', null), { parentId: 'n4' }, USER));

      expect(err.statusCode).toBe(400);
      expect(err.code).toBe('FOLDER_TOO_DEEP');
      expect(err.message).toBe('Se permiten hasta 5 niveles de carpetas');
      expectNoWrites();
    });

    it('[DOC-R10] mover un subárbol de altura 2 debajo de una carpeta de nivel 3 se acepta (llega a 5)', async () => {
      await service.update(record('g1', null), { parentId: 'n3' }, USER);

      expect(prisma.documentFolder.update.mock.calls[0][0].data).toEqual({ parentId: 'n3' });
    });

    it('[DOC-R17] marcar visible cambia solo la marca de esa carpeta, no la de sus hijas ni documentos', async () => {
      await service.update(record('g1', null), { clientVisible: true }, USER);

      expect(prisma.documentFolder.update).toHaveBeenCalledTimes(1);
      expect(prisma.documentFolder.update.mock.calls[0][0].where).toEqual({ id: 'g1' });
      expect(prisma.documentFolder.update.mock.calls[0][0].data).toEqual({ clientVisible: true });
      expect(prisma.documentFolder.updateMany).not.toHaveBeenCalled();
      expect(prisma.file.update).not.toHaveBeenCalled();
      expect(prisma.file.updateMany).not.toHaveBeenCalled();
    });

    it('[DOC-R17] ocultar cambia solo la marca de esa carpeta', async () => {
      await service.update({ ...record('g1', null), clientVisible: true }, { clientVisible: false }, USER);

      expect(prisma.documentFolder.update.mock.calls[0][0].data).toEqual({ clientVisible: false });
      expect(prisma.documentFolder.updateMany).not.toHaveBeenCalled();
      expect(prisma.file.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('softDelete', () => {
    beforeEach(() => {
      prisma.documentFolder.count.mockResolvedValue(0 as never);
      prisma.file.count.mockResolvedValue(0 as never);
    });

    it('[DOC-R23] borrar una carpeta vacía la marca borrada (soft delete), sin borrar la fila', async () => {
      const result = await service.softDelete(record('g2', 'g1'), USER);

      expect(result).toEqual({ deleted: true });
      expect(prisma.documentFolder.update).toHaveBeenCalledTimes(1);
      const call = prisma.documentFolder.update.mock.calls[0][0];
      expect(call.where).toEqual({ id: 'g2' });
      expect(call.data).toEqual({ deletedAt: expect.any(Date), deletedById: USER });
      expect(prisma.documentFolder.delete).not.toHaveBeenCalled();
      expect(prisma.documentFolder.deleteMany).not.toHaveBeenCalled();
      // El contenido se cuenta sin las borradas: una subcarpeta o documento borrado no cuenta.
      expect(prisma.documentFolder.count.mock.calls[0][0]!.where).toEqual({ parentId: 'g2', deletedAt: null });
      expect(prisma.file.count.mock.calls[0][0]!.where).toEqual({ folderId: 'g2', deletedAt: null });
    });

    it('[DOC-R23] una carpeta borrada deja de salir en el listado (el listado filtra deletedAt null)', async () => {
      prisma.documentFolder.findMany.mockResolvedValue([] as never);

      await service.list(PROJECT_TREE);

      expect(prisma.documentFolder.findMany.mock.calls[0][0]!.where).toEqual({
        organizationId: ORG,
        projectId: 'p1',
        deletedAt: null,
      });
    });

    it('[DOC-R24] borrar una carpeta con una subcarpeta no borrada se rechaza con 409 FOLDER_NOT_EMPTY', async () => {
      prisma.documentFolder.count.mockResolvedValue(1 as never);

      const err = await rejection(service.softDelete(record('g1', null), USER));

      expect(err).toBeInstanceOf(AppException);
      expect(err.statusCode).toBe(409);
      expect(err.code).toBe('FOLDER_NOT_EMPTY');
      expect(err.message).toBe('La carpeta tiene contenido. Mové o borrá lo que tiene adentro antes de borrarla.');
      expectNoWrites();
      expect(prisma.documentFolder.delete).not.toHaveBeenCalled();
    });

    it('[DOC-R24] borrar una carpeta con un documento no borrado se rechaza con 409 FOLDER_NOT_EMPTY', async () => {
      prisma.file.count.mockResolvedValue(2 as never);

      const err = await rejection(service.softDelete(record('g2', 'g1'), USER));

      expect(err.statusCode).toBe(409);
      expect(err.code).toBe('FOLDER_NOT_EMPTY');
      expect(err.message).toBe('La carpeta tiene contenido. Mové o borrá lo que tiene adentro antes de borrarla.');
      expectNoWrites();
    });
  });

  describe('pertenencia a la organización', () => {
    it('[DOC-R6] un proyecto de otra organización responde 404', async () => {
      prisma.project.findFirst.mockResolvedValue(null as never);

      const err = await rejection(service.projectTree('p-ajeno', ORG));

      expect(err.statusCode).toBe(404);
      expect(prisma.project.findFirst.mock.calls[0][0]!.where).toEqual({ id: 'p-ajeno', organizationId: ORG });
    });

    it('[DOC-R6] un cliente de otra organización responde 404', async () => {
      prisma.client.findFirst.mockResolvedValue(null as never);

      const err = await rejection(service.clientTree('c-ajeno', ORG));

      expect(err.statusCode).toBe(404);
      expect(prisma.client.findFirst.mock.calls[0][0]!.where).toEqual({ id: 'c-ajeno', organizationId: ORG });
    });

    it('[DOC-R6] una carpeta de otra organización (o borrada) responde 404 FOLDER_NOT_FOUND', async () => {
      prisma.documentFolder.findFirst.mockResolvedValue(null as never);

      const err = await rejection(service.findInOrg('f-ajena', ORG));

      expect(err.statusCode).toBe(404);
      expect(err.code).toBe('FOLDER_NOT_FOUND');
      expect(prisma.documentFolder.findFirst.mock.calls[0][0]!.where).toEqual({
        id: 'f-ajena',
        organizationId: ORG,
        deletedAt: null,
      });
    });

    it('los árboles devuelven la organización y el dueño del árbol', async () => {
      prisma.project.findFirst.mockResolvedValue({ id: 'p1' } as never);
      prisma.client.findFirst.mockResolvedValue({ id: 'c1' } as never);

      await expect(service.projectTree('p1', ORG)).resolves.toEqual(PROJECT_TREE);
      await expect(service.clientTree('c1', ORG)).resolves.toEqual(CLIENT_TREE);
    });
  });
});
