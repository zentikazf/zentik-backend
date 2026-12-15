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
 * documentos-carpetas DOC-R27 (Kind: preserve) — subir un documento sin nombrar carpeta guarda
 * lo mismo que antes de las carpetas.
 *
 * Este archivo tiene que compilar y pasar en la base de la feature (9d51f0d) y en HEAD: por eso
 * no importa nada de las carpetas y no nombra el campo nuevo de `File`. Lo nuevo que pudiera
 * aparecer en lo guardado queda cubierto por `toMatchObject`.
 *
 * Se arma el `FileModule` real (controller, service y permisos reales) sobre Prisma, storage y
 * eventos falsos, y se llama al handler directo. No se sube por HTTP porque el `FileTypeValidator`
 * de Nest 10.4 mira los magic numbers con un `import('file-type')` dinámico que Jest (CommonJS)
 * no puede cargar: bajo Jest toda subida multipart responde 400 antes de llegar al handler.
 */
describe('Subida de documentos sin carpeta (preserve)', () => {
  const ORG = 'org-1';
  const PROJECT = 'p1';
  const CLIENT = 'c1';
  const PM = { id: 'u-pm', email: 'u-pm@test.local', name: 'u-pm', organizationId: ORG, organizationIds: [ORG] } as AuthenticatedUser;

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
    ({
      originalname: 'contrato.pdf',
      mimetype: 'application/pdf',
      size: 1234,
      buffer: Buffer.from('%PDF-1.4'),
    }) as Express.Multer.File;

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
    prisma.file.update.mockImplementation(((args: { where: { id: string }; data: object }) =>
      Promise.resolve({ id: args.where.id, ...args.data })) as never);
    prisma.client.findFirst.mockResolvedValue({ id: CLIENT } as never);
    // `canManageProjectDocument`: PM es Project Manager de la org dueña del proyecto.
    prisma.project.findUnique.mockResolvedValue({ organizationId: ORG, responsibleId: 'otro' } as never);
    prisma.organizationMember.findFirst.mockResolvedValue({ role: { name: 'Project Manager' } } as never);
  });

  it('[DOC-R27] subir un documento al proyecto sin carpeta lo guarda como documento de ese proyecto, con categoría DOCUMENT', async () => {
    const creado = await controller.uploadProjectDocument(PROJECT, pdf(), PM, ' Contrato firmado ', ' Versión final ');

    expect(storage.upload).toHaveBeenCalledTimes(1);
    expect(storage.upload).toHaveBeenCalledWith(expect.stringMatching(/^org-1\/.+\.pdf$/), expect.any(Buffer), 'application/pdf');
    expect(prisma.file.create).toHaveBeenCalledTimes(1);
    const { data } = prisma.file.create.mock.calls[0][0];
    expect(data).toMatchObject({
      organizationId: ORG,
      uploadedById: PM.id,
      taskId: null,
      messageId: null,
      projectId: PROJECT,
      clientId: null,
      name: 'Contrato firmado',
      originalName: 'contrato.pdf',
      description: 'Versión final',
      mimeType: 'application/pdf',
      size: 1234,
      category: 'DOCUMENT',
      documentCategory: null,
    });
    expect(data.key).toBe(storage.upload.mock.calls[0][0]);
    expect(data.url).toBe(data.key);
    // Nace privado: no se marca visible ni se cambia nada después de crearlo.
    expect(data).not.toHaveProperty('clientVisible');
    expect(prisma.file.update).not.toHaveBeenCalled();
    expect(creado).toMatchObject({ id: 'doc-1', projectId: PROJECT, category: 'DOCUMENT' });
    expect(events.emit).toHaveBeenCalledWith('file.uploaded', expect.objectContaining({ fileId: 'doc-1', taskId: null }));
  });

  it('[DOC-R27] sin título ni descripción usa el nombre original y deja la descripción vacía', async () => {
    await controller.uploadProjectDocument(PROJECT, pdf(), PM);

    expect(prisma.file.create.mock.calls[0][0].data).toMatchObject({
      projectId: PROJECT,
      name: 'contrato.pdf',
      description: null,
      category: 'DOCUMENT',
    });
  });

  it('[DOC-R27] quien no gestiona el proyecto sigue recibiendo 403 y no se sube nada', async () => {
    prisma.organizationMember.findFirst.mockResolvedValue({ role: { name: 'Developer' } } as never);

    await expect(controller.uploadProjectDocument(PROJECT, pdf(), PM)).rejects.toMatchObject({
      status: 403,
      message: 'No tenés permiso para subir documentos en este proyecto',
    });

    expect(storage.upload).not.toHaveBeenCalled();
    expect(prisma.file.create).not.toHaveBeenCalled();
  });

  it('subir un documento de cliente sin carpeta guarda lo mismo que antes y respeta clientVisible', async () => {
    prisma.file.findUnique.mockResolvedValue({ id: 'doc-1', clientId: CLIENT, clientVisible: false, organizationId: ORG } as never);

    await controller.uploadClientDocument(CLIENT, pdf(), PM, 'Factura', undefined, 'true');

    expect(prisma.client.findFirst).toHaveBeenCalledWith({ where: { id: CLIENT, organizationId: ORG }, select: { id: true } });
    expect(prisma.file.create.mock.calls[0][0].data).toMatchObject({
      organizationId: ORG,
      uploadedById: PM.id,
      projectId: null,
      clientId: CLIENT,
      name: 'Factura',
      category: 'DOCUMENT',
    });
    expect(prisma.file.update).toHaveBeenCalledWith({ where: { id: 'doc-1' }, data: { clientVisible: true } });
  });
});
