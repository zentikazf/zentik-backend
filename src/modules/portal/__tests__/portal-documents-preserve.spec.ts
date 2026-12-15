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
 * documentos-carpetas — comportamiento del portal que las carpetas NO deben cambiar
 * (requisitos `Kind: preserve`: DOC-R25, DOC-R26, DOC-R28).
 *
 * Este archivo pasa igual antes y después de la feature: no importa nada nuevo y usa solo
 * documentos sin carpeta. Por eso compara con `toMatchObject`, que tolera campos agregados.
 * Prisma mockeado (nunca toca DATABASE_URL).
 */
describe('PortalService — documentos del portal sin carpeta (preserve)', () => {
  const CLIENT = 'client-1';
  const DATE = new Date('2026-12-01T12:00:00Z');

  let prisma: DeepMockProxy<PrismaService>;
  let fileService: DeepMockProxy<FileService>;
  let storage: DeepMockProxy<StorageService>;
  let service: PortalService;

  const row = (id: string, name: string) => ({
    id,
    name,
    description: `Descripción ${name}`,
    originalName: `${id}.pdf`,
    mimeType: 'application/pdf',
    size: 2048,
    parentFileId: null,
    deletedAt: null,
    createdAt: DATE,
    updatedAt: DATE,
    uploadedBy: { name: 'Equipo' },
  });

  const expected = (id: string, name: string) => ({
    id,
    name,
    description: `Descripción ${name}`,
    mimeType: 'application/pdf',
    size: 2048,
    uploadedAt: DATE,
    updatedAt: DATE,
    uploadedByName: 'Equipo',
    deleted: false,
  });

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
    prisma.project.findFirst.mockResolvedValue({ id: 'p1', name: 'Proyecto' } as never);
    res = { redirect: jest.fn() } as unknown as Response & { redirect: jest.Mock };
  });

  it('[DOC-R25] el listado de documentos de un proyecto sigue devolviendo los documentos visibles sin carpeta', async () => {
    prisma.file.findMany.mockResolvedValue([row('d1', 'Contrato'), row('d2', 'Acta')] as never);

    const result = await service.getProjectDocuments('user-1', 'p1');

    expect(result).toHaveLength(2);
    expect(result).toMatchObject([expected('d1', 'Contrato'), expected('d2', 'Acta')]);
    const projectArgs = prisma.project.findFirst.mock.calls[0][0] as any;
    expect(projectArgs.where).toEqual({ id: 'p1', clientId: CLIENT });
    const fileArgs = prisma.file.findMany.mock.calls[0][0] as any;
    expect(fileArgs.where).toEqual({ projectId: 'p1', clientVisible: true });
  });

  it('[DOC-R28] el listado de documentos del cliente sigue devolviendo los documentos visibles sin carpeta', async () => {
    prisma.file.findMany.mockResolvedValue([row('d3', 'Propuesta'), row('d4', 'Presupuesto')] as never);

    const result = await service.getClientDocuments('user-1');

    expect(result).toHaveLength(2);
    expect(result).toMatchObject([expected('d3', 'Propuesta'), expected('d4', 'Presupuesto')]);
    const fileArgs = prisma.file.findMany.mock.calls[0][0] as any;
    expect(fileArgs.where).toEqual({ clientId: CLIENT, clientVisible: true });
  });

  it('[DOC-R26] la descarga de un documento de proyecto no marcado visible sigue respondiendo 403 NOT_VISIBLE', async () => {
    prisma.file.findUnique.mockResolvedValue({
      id: 'd1',
      key: 'org-1/d1.pdf',
      clientVisible: false,
      deletedAt: null,
      projectId: 'p1',
      project: { clientId: CLIENT },
    } as never);

    await expect(service.downloadDocument('user-1', 'd1', req, res)).rejects.toMatchObject({
      statusCode: 403,
      code: 'NOT_VISIBLE',
      message: 'Documento no disponible',
    });
    expect(res.redirect).not.toHaveBeenCalled();
    expect(storage.getSignedUrl).not.toHaveBeenCalled();
    expect(fileService.recordDownload).not.toHaveBeenCalled();
  });

  it('[DOC-R26] la descarga de un documento del cliente no marcado visible sigue respondiendo 403 NOT_VISIBLE', async () => {
    prisma.file.findUnique.mockResolvedValue({
      id: 'd3',
      key: 'org-1/d3.pdf',
      clientId: CLIENT,
      clientVisible: false,
      deletedAt: null,
    } as never);

    await expect(service.downloadClientDocument('user-1', 'd3', req, res)).rejects.toMatchObject({
      statusCode: 403,
      code: 'NOT_VISIBLE',
      message: 'Documento no disponible',
    });
    expect(res.redirect).not.toHaveBeenCalled();
    expect(storage.getSignedUrl).not.toHaveBeenCalled();
    expect(fileService.recordDownload).not.toHaveBeenCalled();
  });
});
