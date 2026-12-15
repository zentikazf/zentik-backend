import 'reflect-metadata';
import { CanActivate, ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import request from 'supertest';
import { AuthGuard } from '../../auth/guards/auth.guard';
import { PrismaService } from '../../../database/prisma.service';
import { GlobalExceptionFilter } from '../../../common/filters';
import { AppConfigService } from '../../../config/app.config';
import { AuthenticatedUser } from '../../../common/interfaces/request.interface';
import { DocumentFolderController } from '../document-folder.controller';
import { DocumentFolderService } from '../document-folder.service';
import { FilePermissionsService } from '../file.permissions';

/**
 * documentos-carpetas T3 — rutas de carpetas del equipo, por HTTP.
 *
 * Nest real con el controller, `DocumentFolderService` y `FilePermissionsService` reales; Prisma
 * mockeado (nunca toca DATABASE_URL). Solo se reemplaza `AuthGuard`, por un stub que deja en el
 * request al usuario ya autenticado.
 *
 * El orden de los chequeos es parte del contrato: equipo (DOC-R4) → organización (DOC-R6) →
 * gestor (DOC-R5). Por eso los casos de DOC-R4 assertan que no se consultó nada, y los de DOC-R6
 * que no se llegó a preguntar por el gestor.
 */
describe('DocumentFolderController — rutas de carpetas', () => {
  const ORG = 'org-1';
  const PROJECT = 'p1';
  const CLIENT = 'c1';

  type Usuario = Pick<AuthenticatedUser, 'id' | 'clientId' | 'roleName'> & { sinOrganizacion?: boolean };
  const CLIENTE: Usuario = { id: 'u-cliente', clientId: CLIENT, roleName: 'Cliente' };
  const PM: Usuario = { id: 'u-pm', clientId: null, roleName: 'Project Manager' };
  const DEV: Usuario = { id: 'u-dev', clientId: null, roleName: 'Developer' };

  /** Rol de cada usuario en la organización, como lo lee `canManageProjectDocument`. */
  const ROLES: Record<string, string> = { 'u-pm': 'Project Manager', 'u-dev': 'Developer' };

  let app: INestApplication;
  let prisma: DeepMockProxy<PrismaService>;
  let usuario: Usuario;

  const authStub: CanActivate = {
    canActivate(context: ExecutionContext) {
      context.switchToHttp().getRequest().user = {
        ...usuario,
        email: `${usuario.id}@test.local`,
        name: usuario.id,
        organizationId: usuario.sinOrganizacion ? undefined : ORG,
        organizationIds: usuario.sinOrganizacion ? [] : [ORG],
      };
      return true;
    },
  };

  const como = (u: Usuario) => {
    usuario = u;
  };

  beforeAll(async () => {
    prisma = mockDeep<PrismaService>();

    const modulo = await Test.createTestingModule({
      controllers: [DocumentFolderController],
      providers: [DocumentFolderService, FilePermissionsService, { provide: PrismaService, useValue: prisma }],
    })
      .overrideGuard(AuthGuard)
      .useValue(authStub)
      .compile();

    app = modulo.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new GlobalExceptionFilter({ isProduction: false } as AppConfigService));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  /** Carpeta `f1` del árbol del proyecto, `fc` del árbol del cliente. */
  const FOLDERS: Record<string, object> = {
    f1: { id: 'f1', organizationId: ORG, projectId: PROJECT, clientId: null, parentId: null, name: 'Planos', clientVisible: false },
    fc: { id: 'fc', organizationId: ORG, projectId: null, clientId: CLIENT, parentId: null, name: 'Facturas', clientVisible: false },
  };

  /** Documento `d1` del árbol del proyecto, `d2` del árbol del cliente (T4). */
  const DOCS: Record<string, object> = {
    d1: { id: 'd1', organizationId: ORG, projectId: PROJECT, clientId: null, folderId: null },
    d2: { id: 'd2', organizationId: ORG, projectId: null, clientId: CLIENT, folderId: 'fc' },
  };

  beforeEach(() => {
    jest.resetAllMocks();

    prisma.project.findFirst.mockResolvedValue({ id: PROJECT } as never);
    prisma.client.findFirst.mockResolvedValue({ id: CLIENT } as never);
    prisma.documentFolder.findFirst.mockImplementation(((args: { where: { id: string } }) =>
      Promise.resolve(FOLDERS[args.where.id] ?? null)) as never);
    prisma.documentFolder.findMany.mockResolvedValue([] as never);
    prisma.documentFolder.create.mockImplementation(((args: { data: object }) =>
      Promise.resolve({ id: 'nueva', ...args.data })) as never);
    prisma.documentFolder.update.mockImplementation(((args: { where: { id: string }; data: object }) =>
      Promise.resolve({ ...FOLDERS[args.where.id], ...args.data })) as never);
    prisma.documentFolder.count.mockResolvedValue(0 as never);
    prisma.file.count.mockResolvedValue(0 as never);
    prisma.file.findFirst.mockImplementation(((args: { where: { id: string } }) => Promise.resolve(DOCS[args.where.id] ?? null)) as never);
    prisma.file.findMany.mockResolvedValue([] as never);
    prisma.file.update.mockImplementation(((args: { where: { id: string }; data: object }) =>
      Promise.resolve({ ...DOCS[args.where.id], ...args.data })) as never);

    // `canManageProjectDocument`: nadie es responsable del proyecto; decide el rol en la org.
    prisma.project.findUnique.mockResolvedValue({ organizationId: ORG, responsibleId: 'otro' } as never);
    prisma.organizationMember.findFirst.mockImplementation(((args: { where: { userId: string } }) =>
      Promise.resolve(ROLES[args.where.userId] ? { role: { name: ROLES[args.where.userId] } } : null)) as never);
  });

  function expectNoWrites() {
    expect(prisma.documentFolder.create).not.toHaveBeenCalled();
    expect(prisma.documentFolder.update).not.toHaveBeenCalled();
    expect(prisma.documentFolder.updateMany).not.toHaveBeenCalled();
    expect(prisma.documentFolder.delete).not.toHaveBeenCalled();
    expect(prisma.file.update).not.toHaveBeenCalled();
    expect(prisma.file.updateMany).not.toHaveBeenCalled();
  }

  type Ruta = [string, 'get' | 'post' | 'patch' | 'delete', string, object | undefined];
  const RUTAS: Ruta[] = [
    ['GET    /projects/:projectId/document-folders', 'get', `/projects/${PROJECT}/document-folders`, undefined],
    ['POST   /projects/:projectId/document-folders', 'post', `/projects/${PROJECT}/document-folders`, { name: 'Planos' }],
    ['GET    /clients/:clientId/document-folders', 'get', `/clients/${CLIENT}/document-folders`, undefined],
    ['POST   /clients/:clientId/document-folders', 'post', `/clients/${CLIENT}/document-folders`, { name: 'Facturas' }],
    ['PATCH  /document-folders/:folderId', 'patch', '/document-folders/f1', { name: 'Otro nombre' }],
    ['DELETE /document-folders/:folderId', 'delete', '/document-folders/f1', undefined],
    ['GET    /projects/:projectId/document-tree', 'get', `/projects/${PROJECT}/document-tree`, undefined],
    ['GET    /clients/:clientId/document-tree', 'get', `/clients/${CLIENT}/document-tree`, undefined],
    ['PATCH  /documents/:fileId/folder', 'patch', '/documents/d1/folder', { folderId: 'f1' }],
  ];

  const llamar = (metodo: Ruta[1], url: string, body?: object) => {
    const req = request(app.getHttpServer())[metodo](url);
    return body ? req.send(body) : req;
  };

  describe('[DOC-R4] un usuario cliente recibe 403 en todas las rutas de carpetas', () => {
    it.each(RUTAS)('[DOC-R4] %s → 403 "Las carpetas las gestiona solo el equipo", sin consultar ni escribir', async (_n, metodo, url, body) => {
      como(CLIENTE);

      const res = await llamar(metodo, url, body).expect(403);

      expect(res.body.error.code).toBe('FORBIDDEN');
      expect(res.body.error.message).toBe('Las carpetas las gestiona solo el equipo');
      expect(prisma.project.findFirst).not.toHaveBeenCalled();
      expect(prisma.client.findFirst).not.toHaveBeenCalled();
      expect(prisma.documentFolder.findFirst).not.toHaveBeenCalled();
      expect(prisma.documentFolder.findMany).not.toHaveBeenCalled();
      expect(prisma.file.findFirst).not.toHaveBeenCalled();
      expect(prisma.file.findMany).not.toHaveBeenCalled();
      expectNoWrites();
    });

    it('[DOC-R4] también un usuario con rol Cliente sin clientId, o sin rol en la organización', async () => {
      for (const u of [
        { id: 'u-x', clientId: null, roleName: 'Cliente' },
        { id: 'u-y', clientId: null, roleName: undefined },
      ]) {
        como(u);
        const res = await llamar('post', `/projects/${PROJECT}/document-folders`, { name: 'Planos' }).expect(403);
        expect(res.body.error.message).toBe('Las carpetas las gestiona solo el equipo');
      }
      expectNoWrites();
    });
  });

  // Sin etiqueta: no es la regla de DOC-R6 (404 para otra organización) sino la defensa que evita
  // que, sin organización en la sesión, los filtros por `organizationId` queden vacíos.
  describe('una sesión sin organización no busca en ninguna', () => {
    it.each(RUTAS)('%s → 403 sin consultar ni escribir', async (_n, metodo, url, body) => {
      como({ ...PM, sinOrganizacion: true });

      const res = await llamar(metodo, url, body).expect(403);

      expect(res.body.error.message).toBe('Las carpetas las gestiona solo el equipo');
      expect(prisma.project.findFirst).not.toHaveBeenCalled();
      expect(prisma.client.findFirst).not.toHaveBeenCalled();
      expect(prisma.documentFolder.findFirst).not.toHaveBeenCalled();
      expect(prisma.documentFolder.findMany).not.toHaveBeenCalled();
      expect(prisma.file.findFirst).not.toHaveBeenCalled();
      expect(prisma.file.findMany).not.toHaveBeenCalled();
      expectNoWrites();
    });
  });

  describe('[DOC-R6] un proyecto, cliente o carpeta de otra organización responde 404', () => {
    it.each(RUTAS)('[DOC-R6] %s → 404 y no cambia nada', async (_n, metodo, url, body) => {
      como(PM);
      prisma.project.findFirst.mockResolvedValue(null as never);
      prisma.client.findFirst.mockResolvedValue(null as never);
      prisma.documentFolder.findFirst.mockResolvedValue(null as never);
      prisma.file.findFirst.mockResolvedValue(null as never);

      await llamar(metodo, url, body).expect(404);

      // El 404 sale antes de preguntar por el gestor: no se filtra si el recurso existe.
      expect(prisma.project.findUnique).not.toHaveBeenCalled();
      expectNoWrites();
    });

    it('[DOC-R6] la búsqueda filtra por la organización del usuario', async () => {
      como(PM);

      await llamar('get', `/projects/${PROJECT}/document-folders`).expect(200);
      await llamar('get', `/clients/${CLIENT}/document-folders`).expect(200);
      await llamar('delete', '/document-folders/f1').expect(200);

      expect(prisma.project.findFirst.mock.calls[0][0]!.where).toEqual({ id: PROJECT, organizationId: ORG });
      expect(prisma.client.findFirst.mock.calls[0][0]!.where).toEqual({ id: CLIENT, organizationId: ORG });
      expect(prisma.documentFolder.findFirst.mock.calls[0][0]!.where).toEqual({ id: 'f1', organizationId: ORG, deletedAt: null });
    });
  });

  describe('[DOC-R5] un miembro del equipo que no gestiona el proyecto no cambia su árbol', () => {
    it('[DOC-R5] POST /projects/:projectId/document-folders → 403 y no crea', async () => {
      como(DEV);

      const res = await llamar('post', `/projects/${PROJECT}/document-folders`, { name: 'Planos' }).expect(403);

      expect(res.body.error.code).toBe('FORBIDDEN');
      expect(prisma.project.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: PROJECT } }));
      expectNoWrites();
    });

    it('[DOC-R5] PATCH /document-folders/:folderId de un proyecto → 403 y no cambia', async () => {
      como(DEV);

      await llamar('patch', '/document-folders/f1', { clientVisible: true }).expect(403);

      expectNoWrites();
    });

    it('[DOC-R5] DELETE /document-folders/:folderId de un proyecto → 403 y no borra', async () => {
      como(DEV);

      await llamar('delete', '/document-folders/f1').expect(403);

      expectNoWrites();
    });

    it('[DOC-R5] el mismo miembro del equipo sí lista las carpetas del proyecto (no las cambia)', async () => {
      como(DEV);

      await llamar('get', `/projects/${PROJECT}/document-folders`).expect(200);

      expect(prisma.project.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('crear carpetas', () => {
    it('[DOC-R1] un gestor del proyecto crea una carpeta en la raíz del proyecto → 201', async () => {
      como(PM);

      const res = await llamar('post', `/projects/${PROJECT}/document-folders`, { name: ' Planos ' }).expect(201);

      expect(prisma.documentFolder.create).toHaveBeenCalledTimes(1);
      expect(prisma.documentFolder.create.mock.calls[0][0].data).toEqual({
        organizationId: ORG,
        projectId: PROJECT,
        clientId: null,
        parentId: null,
        name: 'Planos',
        clientVisible: false,
        createdById: PM.id,
      });
      expect(res.body).toMatchObject({ id: 'nueva', name: 'Planos', parentId: null, clientVisible: false });
    });

    it('[DOC-R1] un gestor del proyecto crea una carpeta debajo de un padre del mismo proyecto → 201', async () => {
      como(PM);
      prisma.documentFolder.findMany.mockResolvedValue([{ id: 'f1', parentId: null, name: 'Planos' }] as never);

      await llamar('post', `/projects/${PROJECT}/document-folders`, { name: 'Cortes', parentId: 'f1' }).expect(201);

      expect(prisma.documentFolder.create.mock.calls[0][0].data).toMatchObject({ projectId: PROJECT, parentId: 'f1', name: 'Cortes' });
    });

    it('[DOC-R2] cualquier miembro del equipo crea una carpeta en el árbol de un cliente de su org → 201', async () => {
      como(DEV);

      await llamar('post', `/clients/${CLIENT}/document-folders`, { name: 'Facturas' }).expect(201);

      expect(prisma.documentFolder.create.mock.calls[0][0].data).toEqual({
        organizationId: ORG,
        projectId: null,
        clientId: CLIENT,
        parentId: null,
        name: 'Facturas',
        clientVisible: false,
        createdById: DEV.id,
      });
      expect(prisma.project.findUnique).not.toHaveBeenCalled();
    });

    it('[DOC-R9] un nombre vacío después del trim o de más de 120 caracteres → 400', async () => {
      como(PM);

      await llamar('post', `/projects/${PROJECT}/document-folders`, { name: '   ' }).expect(400);
      await llamar('post', `/projects/${PROJECT}/document-folders`, { name: 'a'.repeat(121) }).expect(400);
      await llamar('post', `/projects/${PROJECT}/document-folders`, {}).expect(400);

      expectNoWrites();
    });
  });

  describe('cambiar y borrar carpetas', () => {
    it('[DOC-R12] PATCH con parentId null mueve la carpeta a la raíz', async () => {
      como(DEV);

      await llamar('patch', '/document-folders/fc', { parentId: null }).expect(200);

      expect(prisma.documentFolder.update.mock.calls[0][0]).toMatchObject({ where: { id: 'fc' }, data: { parentId: null } });
    });

    it('[DOC-R17] PATCH clientVisible cambia solo la marca de la carpeta', async () => {
      como(PM);

      const res = await llamar('patch', '/document-folders/f1', { clientVisible: true }).expect(200);

      expect(prisma.documentFolder.update.mock.calls[0][0].data).toEqual({ clientVisible: true });
      expect(res.body).toMatchObject({ id: 'f1', clientVisible: true });
    });

    it('un parentId vacío se rechaza con 400, al crear y al mover', async () => {
      como(PM);

      await llamar('post', `/projects/${PROJECT}/document-folders`, { name: 'Planos', parentId: '' }).expect(400);
      await llamar('patch', '/document-folders/f1', { parentId: '' }).expect(400);

      expectNoWrites();
    });

    it('PATCH sin ningún campo → 400 NO_CHANGES', async () => {
      como(PM);

      const res = await llamar('patch', '/document-folders/f1', {}).expect(400);

      expect(res.body.error.code).toBe('NO_CHANGES');
      expectNoWrites();
    });

    it('[DOC-R9] PATCH con name null se rechaza con 400', async () => {
      como(PM);

      await llamar('patch', '/document-folders/f1', { name: null }).expect(400);

      expectNoWrites();
    });

    it('[DOC-R23] DELETE de una carpeta vacía la marca borrada → 200', async () => {
      como(PM);

      const res = await llamar('delete', '/document-folders/f1').expect(200);

      expect(res.body).toEqual({ deleted: true });
      expect(prisma.documentFolder.update.mock.calls[0][0].data).toEqual({ deletedAt: expect.any(Date), deletedById: PM.id });
    });

    it('[DOC-R24] DELETE de una carpeta con contenido → 409 FOLDER_NOT_EMPTY con el mensaje exacto', async () => {
      como(PM);
      prisma.file.count.mockResolvedValue(1 as never);

      const res = await llamar('delete', '/document-folders/f1').expect(409);

      expect(res.body.error.code).toBe('FOLDER_NOT_EMPTY');
      expect(res.body.error.message).toBe('La carpeta tiene contenido. Mové o borrá lo que tiene adentro antes de borrarla.');
      expectNoWrites();
    });
  });

  describe('documentos en el árbol (T4)', () => {
    it('[DOC-R15] PATCH /documents/:fileId/folder: un gestor mueve un documento del proyecto a una carpeta del proyecto → 200', async () => {
      como(PM);
      prisma.documentFolder.findMany.mockResolvedValue([{ id: 'f1', parentId: null, name: 'Planos' }] as never);

      const res = await llamar('patch', '/documents/d1/folder', { folderId: 'f1' }).expect(200);

      expect(prisma.file.findFirst.mock.calls[0][0]!.where).toMatchObject({ id: 'd1', organizationId: ORG, deletedAt: null });
      expect(prisma.file.updateMany).toHaveBeenCalledTimes(1);
      expect(prisma.file.updateMany.mock.calls[0][0]).toEqual({ where: { id: { in: ['d1'] } }, data: { folderId: 'f1' } });
      expect(res.body).toMatchObject({ id: 'd1', folderId: 'f1' });
    });

    it('[DOC-R15] PATCH /documents/:fileId/folder con folderId null lleva el documento a la raíz → 200', async () => {
      como(DEV);

      const res = await llamar('patch', '/documents/d2/folder', { folderId: null }).expect(200);

      expect(prisma.file.updateMany.mock.calls[0][0]).toEqual({ where: { id: { in: ['d2'] } }, data: { folderId: null } });
      expect(res.body).toMatchObject({ id: 'd2', folderId: null });
      // Árbol de cliente: cualquier miembro del equipo de la org lo gestiona.
      expect(prisma.project.findUnique).not.toHaveBeenCalled();
    });

    it('[DOC-R15] un folderId vacío, ausente o que no es texto → 400 y no mueve nada', async () => {
      como(PM);

      await llamar('patch', '/documents/d1/folder', { folderId: '' }).expect(400);
      await llamar('patch', '/documents/d1/folder', {}).expect(400);
      await llamar('patch', '/documents/d1/folder', { folderId: 7 }).expect(400);

      expect(prisma.file.findFirst).not.toHaveBeenCalled();
      expectNoWrites();
    });

    it('[DOC-R5] un miembro del equipo que no gestiona el proyecto no mueve sus documentos → 403', async () => {
      como(DEV);

      const res = await llamar('patch', '/documents/d1/folder', { folderId: 'f1' }).expect(403);

      expect(res.body.error.code).toBe('FORBIDDEN');
      expect(prisma.project.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: PROJECT } }));
      expectNoWrites();
    });

    it('[DOC-R7] mover un documento del proyecto a una carpeta del cliente → 400 FOLDER_OTHER_TREE y no mueve', async () => {
      como(PM);

      const res = await llamar('patch', '/documents/d1/folder', { folderId: 'fc' }).expect(400);

      expect(res.body.error.code).toBe('FOLDER_OTHER_TREE');
      expect(res.body.error.message).toBe('La carpeta no pertenece a este proyecto o cliente');
      expectNoWrites();
    });

    it('[DOC-R18] GET /projects/:projectId/document-tree: cualquier miembro del equipo recibe carpetas y documentos → 200', async () => {
      como(DEV);
      const carpetas = [{ id: 'f1', parentId: null, name: 'Planos', clientVisible: false }];
      const documentos = [{ id: 'd1', folderId: 'f1', name: 'plano.pdf' }];
      prisma.documentFolder.findMany.mockResolvedValue(carpetas as never);
      prisma.file.findMany.mockResolvedValue(documentos as never);

      const res = await llamar('get', `/projects/${PROJECT}/document-tree`).expect(200);

      expect(res.body).toEqual({ folders: carpetas, documents: documentos });
      expect(prisma.project.findFirst.mock.calls[0][0]!.where).toEqual({ id: PROJECT, organizationId: ORG });
      expect(prisma.file.findMany.mock.calls[0][0]!.where).toMatchObject({ organizationId: ORG, projectId: PROJECT, deletedAt: null, taskId: null });
      expect(prisma.file.findMany.mock.calls[0][0]).not.toHaveProperty('take');
      // Listar no cambia el árbol: no pregunta por el gestor.
      expect(prisma.project.findUnique).not.toHaveBeenCalled();
      expectNoWrites();
    });

    it('[DOC-R18] GET /clients/:clientId/document-tree devuelve el árbol del cliente → 200', async () => {
      como(DEV);

      const res = await llamar('get', `/clients/${CLIENT}/document-tree`).expect(200);

      expect(res.body).toEqual({ folders: [], documents: [] });
      expect(prisma.client.findFirst.mock.calls[0][0]!.where).toEqual({ id: CLIENT, organizationId: ORG });
      expect(prisma.file.findMany.mock.calls[0][0]!.where).toMatchObject({ organizationId: ORG, clientId: CLIENT, deletedAt: null });
      expectNoWrites();
    });
  });
});
