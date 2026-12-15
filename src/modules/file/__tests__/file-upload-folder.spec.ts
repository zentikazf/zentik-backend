import 'reflect-metadata';
import { Global, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { AuthGuard } from '../../auth/guards/auth.guard';
import { PrismaService } from '../../../database/prisma.service';
import { StorageService } from '../../../infrastructure/storage/storage.service';
import { AuthenticatedUser } from '../../../common/interfaces/request.interface';
import { FileModule } from '../file.module';
import { FileController } from '../file.controller';

/**
 * documentos-carpetas T4 — DOC-R14: subir un documento directo a una carpeta de su árbol.
 *
 * `POST /projects/:projectId/documents` y `POST /clients/:clientId/documents` reciben `folderId`
 * por query. Se arma el `FileModule` real (controller, `FileService`, `DocumentFolderService` y
 * permisos reales) sobre Prisma, storage y eventos falsos, y se llama al handler directo: bajo Jest
 * el `FileTypeValidator` de Nest 10.4 rechaza toda subida multipart (su `import('file-type')`
 * dinámico no carga en CommonJS), así que por HTTP nunca se llega al handler. El status de cada
 * rechazo es el `statusCode` del `AppException`, que el filtro global devuelve tal cual.
 *
 * Carpetas de la organización `org-1`: `f1` del proyecto `p1`, `f2` del proyecto `p2` y `fc` del
 * cliente `c1`.
 */
describe('Subir un documento a una carpeta (DOC-R14)', () => {
  const ORG = 'org-1';
  const PROJECT = 'p1';
  const CLIENT = 'c1';
  const PM = { id: 'u-pm', email: 'u-pm@test.local', name: 'u-pm', organizationId: ORG, organizationIds: [ORG] } as AuthenticatedUser;

  type Carpeta = { id: string; parentId: string | null; name: string; projectId: string | null; clientId: string | null };
  const CARPETAS: Record<string, Carpeta> = {
    f1: { id: 'f1', parentId: null, name: 'Planos', projectId: PROJECT, clientId: null },
    f2: { id: 'f2', parentId: null, name: 'Otros', projectId: 'p2', clientId: null },
    fc: { id: 'fc', parentId: null, name: 'Facturas', projectId: null, clientId: CLIENT },
  };

  let prisma: DeepMockProxy<PrismaService>;
  let controller: FileController;
  const storage = { upload: jest.fn(), getSignedUrl: jest.fn(), delete: jest.fn() };
  const events = { emit: jest.fn() };

  @Global()
  @Module({
    providers: [
      { provide: PrismaService, useFactory: () => prisma },
      { provide: StorageService, useValue: storage },
      { provide: EventEmitter2, useValue: events },
    ],
    exports: [PrismaService, StorageService, EventEmitter2],
  })
  class InfraFalsa {}

  const pdf = (): Express.Multer.File =>
    ({ originalname: 'plano.pdf', mimetype: 'application/pdf', size: 99, buffer: Buffer.from('%PDF-1.4') }) as Express.Multer.File;

  const subirAlProyecto = (folderId?: string) => controller.uploadProjectDocument(PROJECT, pdf(), PM, undefined, undefined, folderId);
  const subirAlCliente = (folderId?: string) => controller.uploadClientDocument(CLIENT, pdf(), PM, undefined, undefined, undefined, folderId);

  beforeAll(async () => {
    prisma = mockDeep<PrismaService>();
    const modulo = await Test.createTestingModule({ imports: [InfraFalsa, FileModule] })
      .overrideGuard(AuthGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = modulo.get(FileController);
  });

  beforeEach(() => {
    jest.resetAllMocks();
    storage.upload.mockResolvedValue('ok');
    prisma.file.create.mockImplementation(((args: { data: object }) => Promise.resolve({ id: 'doc-1', ...args.data })) as never);
    prisma.project.findFirst.mockResolvedValue({ id: PROJECT } as never);
    prisma.client.findFirst.mockResolvedValue({ id: CLIENT } as never);
    // Las carpetas no borradas de un árbol (todas son de `org-1`).
    prisma.documentFolder.findMany.mockImplementation(((args: { where: { projectId?: string; clientId?: string } }) =>
      Promise.resolve(
        Object.values(CARPETAS)
          .filter((c) => (args.where.projectId ? c.projectId === args.where.projectId : c.clientId === args.where.clientId))
          .map(({ id, parentId, name }) => ({ id, parentId, name })),
      )) as never);
    prisma.documentFolder.findFirst.mockImplementation(((args: { where: { id: string } }) =>
      Promise.resolve(CARPETAS[args.where.id] ?? null)) as never);
    // `canManageProjectDocument`: PM es Project Manager de la org dueña del proyecto.
    prisma.project.findUnique.mockResolvedValue({ organizationId: ORG, responsibleId: 'otro' } as never);
    prisma.organizationMember.findFirst.mockResolvedValue({ role: { name: 'Project Manager' } } as never);
  });

  function expectNadaSubido() {
    expect(storage.upload).not.toHaveBeenCalled();
    expect(prisma.file.create).not.toHaveBeenCalled();
    expect(prisma.file.update).not.toHaveBeenCalled();
  }

  it('[DOC-R14] un gestor sube un documento a una carpeta del proyecto y queda guardado en esa carpeta', async () => {
    const creado = await subirAlProyecto('f1');

    expect(prisma.project.findFirst).toHaveBeenCalledWith({ where: { id: PROJECT, organizationId: ORG }, select: { id: true } });
    expect(prisma.documentFolder.findMany.mock.calls[0][0]!.where).toEqual({ organizationId: ORG, projectId: PROJECT, deletedAt: null });
    expect(storage.upload).toHaveBeenCalledTimes(1);
    expect(prisma.file.create).toHaveBeenCalledTimes(1);
    expect(prisma.file.create.mock.calls[0][0].data).toMatchObject({
      organizationId: ORG,
      uploadedById: PM.id,
      projectId: PROJECT,
      clientId: null,
      category: 'DOCUMENT',
      folderId: 'f1',
    });
    expect(creado).toMatchObject({ id: 'doc-1', folderId: 'f1' });
  });

  it('[DOC-R14] un gestor sube un documento a una carpeta del cliente y queda guardado en esa carpeta', async () => {
    const creado = await subirAlCliente('fc');

    expect(prisma.documentFolder.findMany.mock.calls[0][0]!.where).toEqual({ organizationId: ORG, clientId: CLIENT, deletedAt: null });
    expect(prisma.file.create.mock.calls[0][0].data).toMatchObject({
      organizationId: ORG,
      projectId: null,
      clientId: CLIENT,
      category: 'DOCUMENT',
      folderId: 'fc',
    });
    expect(creado).toMatchObject({ id: 'doc-1', folderId: 'fc' });
  });

  it('[DOC-R14] sin folderId no consulta carpetas y el documento queda en la raíz, en el proyecto y en el cliente', async () => {
    await subirAlProyecto();
    await subirAlCliente();

    expect(prisma.documentFolder.findMany).not.toHaveBeenCalled();
    expect(prisma.documentFolder.findFirst).not.toHaveBeenCalled();
    expect(prisma.project.findFirst).not.toHaveBeenCalled();
    expect(prisma.file.create).toHaveBeenCalledTimes(2);
    expect(prisma.file.create.mock.calls[0][0].data).toMatchObject({ projectId: PROJECT, category: 'DOCUMENT', folderId: null });
    expect(prisma.file.create.mock.calls[1][0].data).toMatchObject({ clientId: CLIENT, category: 'DOCUMENT', folderId: null });
  });

  it('[DOC-R7] una carpeta del árbol de un cliente al subir al proyecto → 400 FOLDER_OTHER_TREE y no sube nada', async () => {
    await expect(subirAlProyecto('fc')).rejects.toMatchObject({
      statusCode: 400,
      code: 'FOLDER_OTHER_TREE',
      message: 'La carpeta no pertenece a este proyecto o cliente',
    });
    expectNadaSubido();
  });

  it('[DOC-R7] una carpeta de otro proyecto al subir al proyecto → 400 FOLDER_OTHER_TREE y no sube nada', async () => {
    await expect(subirAlProyecto('f2')).rejects.toMatchObject({ statusCode: 400, code: 'FOLDER_OTHER_TREE' });
    expectNadaSubido();
  });

  it('[DOC-R7] una carpeta de un proyecto al subir al cliente → 400 FOLDER_OTHER_TREE y no sube nada', async () => {
    await expect(subirAlCliente('f1')).rejects.toMatchObject({
      statusCode: 400,
      code: 'FOLDER_OTHER_TREE',
      message: 'La carpeta no pertenece a este proyecto o cliente',
    });
    expectNadaSubido();
  });

  it('[DOC-R14] una carpeta inexistente, borrada o de otra organización → 404 FOLDER_NOT_FOUND y no sube nada', async () => {
    await expect(subirAlProyecto('no-existe')).rejects.toMatchObject({ statusCode: 404, code: 'FOLDER_NOT_FOUND' });
    await expect(subirAlCliente('no-existe')).rejects.toMatchObject({ statusCode: 404, code: 'FOLDER_NOT_FOUND' });

    // La búsqueda fuera del árbol filtra por la organización del usuario y descarta las borradas.
    expect(prisma.documentFolder.findFirst.mock.calls[0][0]!.where).toEqual({ id: 'no-existe', organizationId: ORG, deletedAt: null });
    expectNadaSubido();
  });

  it('[DOC-R14] un folderId vacío o repetido en la query → 400 sin consultar carpetas ni subir nada', async () => {
    await expect(subirAlProyecto('')).rejects.toMatchObject({ statusCode: 400, code: 'BAD_REQUEST' });
    await expect(subirAlCliente('')).rejects.toMatchObject({ statusCode: 400, code: 'BAD_REQUEST' });
    await expect(subirAlProyecto(['f1', 'f1'] as unknown as string)).rejects.toMatchObject({ statusCode: 400, code: 'BAD_REQUEST' });

    expect(prisma.documentFolder.findMany).not.toHaveBeenCalled();
    expect(prisma.documentFolder.findFirst).not.toHaveBeenCalled();
    expectNadaSubido();
  });

  it('[DOC-R14] un proyecto de otra organización con folderId → 404 PROJECT_NOT_FOUND y no sube nada', async () => {
    prisma.project.findFirst.mockResolvedValue(null as never);

    await expect(subirAlProyecto('f1')).rejects.toMatchObject({ statusCode: 404, code: 'PROJECT_NOT_FOUND' });

    expect(prisma.documentFolder.findMany).not.toHaveBeenCalled();
    expectNadaSubido();
  });

  it('[DOC-R14] quien no gestiona el proyecto recibe el 403 de siempre antes de mirar la carpeta', async () => {
    prisma.organizationMember.findFirst.mockResolvedValue({ role: { name: 'Developer' } } as never);

    await expect(subirAlProyecto('f1')).rejects.toMatchObject({
      status: 403,
      message: 'No tenés permiso para subir documentos en este proyecto',
    });

    expect(prisma.documentFolder.findMany).not.toHaveBeenCalled();
    expectNadaSubido();
  });
});
