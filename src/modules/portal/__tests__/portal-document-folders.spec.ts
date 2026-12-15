import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Request, Response } from 'express';
import { PortalService } from '../portal.service';
import { PrismaService } from '../../../database/prisma.service';
import { AppConfigService } from '../../../config/app.config';
import { AuditService } from '../../audit/audit.service';
import { FileService } from '../../file/file.service';
import { StorageService } from '../../../infrastructure/storage/storage.service';
import { OutboxService } from '../../sync/outbox.service';
import { ClientBillingPdfService } from '../../client-billing/client-billing-pdf.service';
import { SlaResolverService } from '../../sla/sla-resolver.service';
import { CriticalityConfigService } from '../../sla/criticality-config.service';
import { TicketTypeAvailabilityService } from '../../sla/ticket-type-availability.service';

/**
 * documentos-carpetas T5 — el portal aplica la rama visible de las carpetas (DOC-R19 a DOC-R22).
 *
 * Prisma mockeado (nunca toca DATABASE_URL). Los `findMany` de archivos y carpetas filtran el
 * fixture con el `where` que recibe (igualdad campo a campo), como lo haría la base: así un
 * documento no visible o una carpeta borrada no llegan al servicio, igual que en producción.
 *
 * Árbol del proyecto `p1` y del cliente `client-1` (el mismo dibujo, ids distintos):
 *
 *   Contratos (visible) → Anexos (visible)
 *   Interno (oculta)    → Visible bajo oculta (visible)
 *   Borrada (visible, borrada)
 *   + documentos en la raíz
 */
describe('PortalService — carpetas de documentos en el portal', () => {
  const CLIENT = 'client-1';
  const OTHER_CLIENT = 'client-2';
  const DATE = new Date('2026-12-01T12:00:00Z');

  let prisma: DeepMockProxy<PrismaService>;
  let fileService: DeepMockProxy<FileService>;
  let storage: DeepMockProxy<StorageService>;
  let service: PortalService;

  type FolderRow = {
    id: string;
    name: string;
    parentId: string | null;
    clientVisible: boolean;
    deletedAt: Date | null;
    projectId: string | null;
    clientId: string | null;
  };

  const tree = (prefix: string, owner: { projectId: string | null; clientId: string | null }): FolderRow[] => {
    const row = (id: string, name: string, parentId: string | null, clientVisible: boolean, deletedAt: Date | null = null) => ({
      id: `${prefix}${id}`,
      name,
      parentId: parentId ? `${prefix}${parentId}` : null,
      clientVisible,
      deletedAt,
      ...owner,
    });
    return [
      row('A', 'Contratos', null, true),
      row('B', 'Anexos', 'A', true),
      row('H', 'Interno', null, false),
      row('HV', 'Visible bajo oculta', 'H', true),
      row('D', 'Borrada', null, true, DATE),
    ];
  };

  const PROJECT_FOLDERS = tree('p', { projectId: 'p1', clientId: null });
  const CLIENT_FOLDERS = tree('c', { projectId: null, clientId: CLIENT });
  // Una carpeta de otro proyecto con el mismo id de la oculta no se mezcla con este árbol.
  const FOREIGN_FOLDERS: FolderRow[] = [
    { id: 'x1', name: 'Ajena', parentId: null, clientVisible: true, deletedAt: null, projectId: 'p9', clientId: null },
  ];

  const doc = (id: string, folderId: string | null, owner: { projectId?: string; clientId?: string }, clientVisible = true) => ({
    id,
    name: `Documento ${id}`,
    description: null,
    originalName: `${id}.pdf`,
    mimeType: 'application/pdf',
    size: 100,
    parentFileId: null,
    deletedAt: null,
    createdAt: DATE,
    updatedAt: DATE,
    uploadedBy: { name: 'Equipo' },
    folderId,
    clientVisible,
    projectId: owner.projectId ?? null,
    clientId: owner.clientId ?? null,
  });

  const matches = (row: Record<string, unknown>, where: Record<string, unknown>) =>
    Object.entries(where).every(([key, value]) => row[key] === value);

  function serveFiles(rows: Record<string, unknown>[]) {
    prisma.file.findMany.mockImplementation(((args: { where: Record<string, unknown> }) =>
      Promise.resolve(rows.filter((r) => matches(r, args.where)))) as never);
  }

  function serveFolders(rows: FolderRow[]) {
    prisma.documentFolder.findMany.mockImplementation(((args: { where: Record<string, unknown> }) =>
      Promise.resolve(rows.filter((r) => matches(r, args.where)))) as never);
  }

  const req = { ip: '10.0.0.1', headers: { 'user-agent': 'jest' } } as unknown as Request;
  let res: Response & { redirect: jest.Mock };

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    fileService = mockDeep<FileService>();
    storage = mockDeep<StorageService>();
    service = new PortalService(
      prisma,
      mockDeep<EventEmitter2>(),
      mockDeep<AuditService>(),
      fileService,
      storage,
      mockDeep<OutboxService>(),
      mockDeep<ClientBillingPdfService>(),
      mockDeep<AppConfigService>(),
      mockDeep<SlaResolverService>(),
      mockDeep<CriticalityConfigService>(),
      mockDeep<TicketTypeAvailabilityService>(),
    );
    // getClientByUserId → owner path
    prisma.client.findFirst.mockResolvedValue({ id: CLIENT, organizationId: 'org-1' } as never);
    // El proyecto p1 es del cliente; cualquier otro es "de otro cliente".
    prisma.project.findFirst.mockImplementation(((args: { where: { id: string; clientId: string } }) =>
      Promise.resolve(
        args.where.id === 'p1' && args.where.clientId === CLIENT ? { id: 'p1', name: 'Proyecto' } : null,
      )) as never);
    serveFolders([...PROJECT_FOLDERS, ...CLIENT_FOLDERS, ...FOREIGN_FOLDERS]);
    storage.getSignedUrl.mockResolvedValue('https://signed.example/doc');
    res = { redirect: jest.fn() } as unknown as Response & { redirect: jest.Mock };
  });

  // ── Listados ──────────────────────────────────────────────────────────────

  it('[DOC-R19] el listado de documentos del proyecto omite lo que está en una carpeta oculta o bajo una oculta, aunque el documento esté visible', async () => {
    const p = { projectId: 'p1' };
    serveFiles([
      doc('dRoot', null, p),
      doc('dA', 'pA', p),
      doc('dB', 'pB', p),
      doc('dH', 'pH', p),
      doc('dHV', 'pHV', p),
      doc('dD', 'pD', p),
      doc('dForeign', 'x1', p),
    ]);

    const result = await service.getProjectDocuments('user-1', 'p1');

    expect(result.map((d) => [d.id, d.folderId])).toEqual([
      ['dRoot', null],
      ['dA', 'pA'],
      ['dB', 'pB'],
    ]);
    expect(result[1]).toMatchObject({ name: 'Documento dA', uploadedByName: 'Equipo', deleted: false });
    // Las carpetas se leen solo del árbol de este proyecto, sin las borradas.
    expect(prisma.documentFolder.findMany).toHaveBeenCalledTimes(1);
    expect((prisma.documentFolder.findMany.mock.calls[0][0] as any).where).toEqual({ projectId: 'p1', deletedAt: null });
  });

  it('[DOC-R19] el listado de documentos del cliente omite lo que está en una carpeta oculta o bajo una oculta, aunque el documento esté visible', async () => {
    const c = { clientId: CLIENT };
    serveFiles([
      doc('dRoot', null, c),
      doc('dA', 'cA', c),
      doc('dB', 'cB', c),
      doc('dH', 'cH', c),
      doc('dHV', 'cHV', c),
      doc('dD', 'cD', c),
    ]);

    const result = await service.getClientDocuments('user-1');

    expect(result.map((d) => [d.id, d.folderId])).toEqual([
      ['dRoot', null],
      ['dA', 'cA'],
      ['dB', 'cB'],
    ]);
    expect((prisma.documentFolder.findMany.mock.calls[0][0] as any).where).toEqual({ clientId: CLIENT, deletedAt: null });
  });

  it('[DOC-R16] un documento sin carpeta, como los que existían antes de las carpetas, se lista en la raíz aunque haya carpetas ocultas', async () => {
    serveFiles([doc('dOld', null, { projectId: 'p1' }), doc('dH', 'pH', { projectId: 'p1' })]);
    const project = await service.getProjectDocuments('user-1', 'p1');

    serveFiles([doc('dOld', null, { clientId: CLIENT }), doc('dH', 'cH', { clientId: CLIENT })]);
    const client = await service.getClientDocuments('user-1');

    expect(project.map((d) => [d.id, d.folderId])).toEqual([['dOld', null]]);
    expect(client.map((d) => [d.id, d.folderId])).toEqual([['dOld', null]]);
  });

  it('[DOC-R19] un listado sin documentos en carpetas no consulta las carpetas', async () => {
    serveFiles([doc('dRoot', null, { projectId: 'p1' })]);
    await service.getProjectDocuments('user-1', 'p1');

    serveFiles([doc('dRoot', null, { clientId: CLIENT })]);
    await service.getClientDocuments('user-1');

    expect(prisma.documentFolder.findMany).not.toHaveBeenCalled();
  });

  it('[DOC-R20] devuelve las carpetas de la rama visible de un proyecto del cliente con su padre', async () => {
    const folders = await service.getProjectDocumentFolders('user-1', 'p1');

    expect(folders).toEqual([
      { id: 'pA', name: 'Contratos', parentId: null },
      { id: 'pB', name: 'Anexos', parentId: 'pA' },
    ]);
    expect((prisma.documentFolder.findMany.mock.calls[0][0] as any).where).toEqual({ projectId: 'p1', deletedAt: null });
  });

  it('[DOC-R20] las carpetas de un proyecto de otro cliente responden 404 PROJECT_NOT_FOUND sin leer carpetas', async () => {
    prisma.project.findFirst.mockResolvedValue(null);

    await expect(service.getProjectDocumentFolders('user-1', 'p-other')).rejects.toMatchObject({
      statusCode: 404,
      code: 'PROJECT_NOT_FOUND',
    });
    expect((prisma.project.findFirst.mock.calls[0][0] as any).where).toEqual({ id: 'p-other', clientId: CLIENT });
    expect(prisma.documentFolder.findMany).not.toHaveBeenCalled();
  });

  it('[DOC-R20] devuelve las carpetas de la rama visible del cliente del usuario con su padre', async () => {
    const folders = await service.getClientDocumentFolders('user-1');

    expect(folders).toEqual([
      { id: 'cA', name: 'Contratos', parentId: null },
      { id: 'cB', name: 'Anexos', parentId: 'cA' },
    ]);
    expect((prisma.documentFolder.findMany.mock.calls[0][0] as any).where).toEqual({ clientId: CLIENT, deletedAt: null });
  });

  it('[DOC-R20] cada documento listado trae su carpeta, que es una de las carpetas listadas', async () => {
    serveFiles([doc('dB', 'pB', { projectId: 'p1' }), doc('dRoot', null, { projectId: 'p1' })]);

    const documents = await service.getProjectDocuments('user-1', 'p1');
    const folders = await service.getProjectDocumentFolders('user-1', 'p1');

    const folderIds = new Set(folders.map((f) => f.id));
    expect(documents.map((d) => d.folderId)).toEqual(['pB', null]);
    expect(folderIds.has('pB')).toBe(true);
  });

  it('[DOC-R22] un documento no marcado visible no aparece aunque su carpeta y sus ancestros estén visibles', async () => {
    const p = { projectId: 'p1' };
    serveFiles([doc('dVisible', 'pB', p), doc('dHidden', 'pB', p, false)]);

    const projectDocs = await service.getProjectDocuments('user-1', 'p1');

    const c = { clientId: CLIENT };
    serveFiles([doc('dVisible', 'cB', c), doc('dHidden', 'cB', c, false)]);
    const clientDocs = await service.getClientDocuments('user-1');

    expect(projectDocs.map((d) => [d.id, d.folderId])).toEqual([['dVisible', 'pB']]);
    expect(clientDocs.map((d) => [d.id, d.folderId])).toEqual([['dVisible', 'cB']]);
  });

  // ── Descargas ─────────────────────────────────────────────────────────────

  const projectFile = (folderId: string | null) => ({
    id: 'f1',
    key: 'org-1/f1.pdf',
    clientVisible: true,
    deletedAt: null,
    projectId: 'p1',
    project: { clientId: CLIENT },
    folderId,
  });

  const clientFile = (folderId: string | null) => ({
    id: 'f2',
    key: 'org-1/f2.pdf',
    clientId: CLIENT,
    clientVisible: true,
    deletedAt: null,
    folderId,
  });

  it('[DOC-R21] la descarga de un documento de proyecto bajo una carpeta oculta responde 403 NOT_VISIBLE y no entrega el archivo', async () => {
    prisma.file.findUnique.mockResolvedValue(projectFile('pHV') as never);

    await expect(service.downloadDocument('user-1', 'f1', req, res)).rejects.toMatchObject({
      statusCode: 403,
      code: 'NOT_VISIBLE',
      message: 'Documento no disponible',
    });
    expect(res.redirect).not.toHaveBeenCalled();
    expect(storage.getSignedUrl).not.toHaveBeenCalled();
    expect(fileService.recordDownload).not.toHaveBeenCalled();
    expect((prisma.documentFolder.findMany.mock.calls[0][0] as any).where).toEqual({ projectId: 'p1', deletedAt: null });
  });

  it('[DOC-R21] la descarga de un documento de proyecto en una carpeta oculta o borrada responde 403 NOT_VISIBLE', async () => {
    for (const folderId of ['pH', 'pD', 'x1']) {
      prisma.file.findUnique.mockResolvedValue(projectFile(folderId) as never);

      await expect(service.downloadDocument('user-1', 'f1', req, res)).rejects.toMatchObject({
        statusCode: 403,
        code: 'NOT_VISIBLE',
      });
    }
    expect(res.redirect).not.toHaveBeenCalled();
  });

  it('[DOC-R21] la descarga de un documento del cliente bajo una carpeta oculta responde 403 NOT_VISIBLE y no entrega el archivo', async () => {
    prisma.file.findUnique.mockResolvedValue(clientFile('cHV') as never);

    await expect(service.downloadClientDocument('user-1', 'f2', req, res)).rejects.toMatchObject({
      statusCode: 403,
      code: 'NOT_VISIBLE',
      message: 'Documento no disponible',
    });
    expect(res.redirect).not.toHaveBeenCalled();
    expect(storage.getSignedUrl).not.toHaveBeenCalled();
    expect(fileService.recordDownload).not.toHaveBeenCalled();
    expect((prisma.documentFolder.findMany.mock.calls[0][0] as any).where).toEqual({ clientId: CLIENT, deletedAt: null });
  });

  it('[DOC-R21] un documento en la rama visible se sigue descargando: registra la descarga y redirige a la URL firmada', async () => {
    prisma.file.findUnique.mockResolvedValueOnce(projectFile('pB') as never);
    await service.downloadDocument('user-1', 'f1', req, res);

    prisma.file.findUnique.mockResolvedValueOnce(clientFile('cB') as never);
    await service.downloadClientDocument('user-1', 'f2', req, res);

    expect(fileService.recordDownload).toHaveBeenNthCalledWith(1, 'f1', 'user-1', '10.0.0.1', 'jest');
    expect(fileService.recordDownload).toHaveBeenNthCalledWith(2, 'f2', 'user-1', '10.0.0.1', 'jest');
    expect(res.redirect).toHaveBeenCalledTimes(2);
    expect(res.redirect).toHaveBeenCalledWith('https://signed.example/doc');
  });

  it('[DOC-R21] la descarga de un documento en la raíz no consulta carpetas', async () => {
    prisma.file.findUnique.mockResolvedValueOnce(projectFile(null) as never);
    await service.downloadDocument('user-1', 'f1', req, res);

    prisma.file.findUnique.mockResolvedValueOnce(clientFile(null) as never);
    await service.downloadClientDocument('user-1', 'f2', req, res);

    expect(prisma.documentFolder.findMany).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledTimes(2);
  });

  it('[DOC-R21] un documento de otro cliente sigue respondiendo 403 FORBIDDEN antes de mirar carpetas', async () => {
    prisma.file.findUnique.mockResolvedValue({ ...projectFile('pB'), project: { clientId: OTHER_CLIENT } } as never);

    await expect(service.downloadDocument('user-1', 'f1', req, res)).rejects.toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
    });
    expect(prisma.documentFolder.findMany).not.toHaveBeenCalled();
  });
});
