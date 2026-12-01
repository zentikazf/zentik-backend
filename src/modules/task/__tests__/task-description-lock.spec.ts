import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AppException } from '../../../common/filters/app-exception';
import { TaskService } from '../task.service';
import { UpdateTaskDto } from '../dto';
import { PrismaService } from '../../../database/prisma.service';
import { ProjectService } from '../../project/project.service';
import { ClientService } from '../../client/client.service';
import { TaskHoursGuardService } from '../task-hours-guard.service';

/**
 * #75 (R1, R4.1) — la descripción de una tarea creada desde un ticket es lo que escribió el
 * cliente: `updateTask` la rechaza con 409 TASK_DESCRIPTION_LOCKED antes de abrir la
 * transacción, así que no guarda nada, tampoco el resto del mismo PATCH.
 *
 * "Distinta" se compara con null/undefined normalizados a '' (D5) y el ticket se consulta
 * SÓLO cuando la descripción cambia (D3): los demás PATCH no suman queries.
 *
 * Prisma MOCKEADO — NUNCA toca DATABASE_URL.
 */
describe('TaskService.updateTask — descripción de una tarea de ticket (#75)', () => {
  const TASK_ID = 'task-1';
  const ORG_ID = 'org-1';
  const USER_ID = 'user-1';
  const DESCRIPCION_CLIENTE = 'No puedo entrar al sistema.\nMe da error 500.';
  const MENSAJE_409 =
    'La descripción de una tarea creada desde un ticket no se puede editar. Para agregar contexto usá los comentarios internos o el chat con el cliente.';

  let prisma: DeepMockProxy<PrismaService>;
  let eventEmitter: DeepMockProxy<EventEmitter2>;
  let service: TaskService;

  /** La tarea cargada (lo mínimo que `updateTask` lee) y si tiene ticket. */
  function dada(description: string | null, conTicket: boolean) {
    prisma.task.findFirst.mockResolvedValue({
      id: TASK_ID,
      projectId: 'proj-1',
      title: 'Tarea',
      description,
      status: 'TODO',
      priority: 'MEDIUM',
      project: { organizationId: ORG_ID },
    } as never);
    prisma.ticket.findUnique.mockResolvedValue((conTicket ? { id: 'ticket-1' } : null) as never);
  }

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    eventEmitter = mockDeep<EventEmitter2>();
    service = new TaskService(
      prisma,
      eventEmitter,
      mockDeep<ProjectService>(),
      mockDeep<ClientService>(),
      mockDeep<TaskHoursGuardService>(),
    );

    // La tx callback recibe el propio prisma mock como tx. Cast puntual: `$transaction`
    // está sobrecargado (array | callback) y el mock sólo implementa la forma callback.
    prisma.$transaction.mockImplementation(((cb: (tx: PrismaService) => unknown) => cb(prisma)) as never);
    prisma.task.update.mockResolvedValue({ id: TASK_ID } as never);
    prisma.task.findUnique.mockResolvedValue({ id: TASK_ID, title: 'Tarea', status: 'TODO' } as never);
  });

  it.each<[string, UpdateTaskDto]>([
    ['sólo la descripción', { description: 'Texto editado por el equipo' }],
    ['la descripción junto con el título', { title: 'Título nuevo', description: 'Texto editado por el equipo' }],
    ["vaciarla con ''", { description: '' }],
    ['vaciarla con null', { description: null } as unknown as UpdateTaskDto],
  ])(
    'R1.1 / R4.1.1 — tarea con ticket + descripción distinta (%s) → 409 TASK_DESCRIPTION_LOCKED, sin transacción ni update',
    async (_caso, dto) => {
      dada(DESCRIPCION_CLIENTE, true);

      const err = await service.updateTask(TASK_ID, dto, USER_ID, ORG_ID).catch((e: unknown) => e);

      expect(err).toBeInstanceOf(AppException);
      expect(err).toMatchObject({
        statusCode: 409,
        code: 'TASK_DESCRIPTION_LOCKED',
        message: MENSAJE_409,
        details: { taskId: TASK_ID },
      });
      expect(prisma.ticket.findUnique).toHaveBeenCalledWith({ where: { taskId: TASK_ID }, select: { id: true } });
      // No se guarda nada, tampoco los otros campos del mismo PATCH.
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.task.update).not.toHaveBeenCalled();
      expect(eventEmitter.emit).not.toHaveBeenCalled();
    },
  );

  it.each<[string, string | null, UpdateTaskDto]>([
    ['el mismo texto', DESCRIPCION_CLIENTE, { description: DESCRIPCION_CLIENTE }],
    ["null guardado contra '' enviado", null, { description: '' }],
    // El DTO deja pasar null en runtime (@IsOptional) aunque el tipo diga string.
    ["'' guardado contra null enviado", '', { description: null } as unknown as UpdateTaskDto],
  ])(
    'R1.2 / R1.5 / R4.1.2 — tarea con ticket + la misma descripción (%s) → pasa, sin consultar el ticket',
    async (_caso, guardada, dto) => {
      dada(guardada, true);

      await service.updateTask(TASK_ID, dto, USER_ID, ORG_ID);

      expect(prisma.task.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: TASK_ID },
          data: expect.objectContaining({ description: dto.description }),
        }),
      );
      expect(prisma.ticket.findUnique).not.toHaveBeenCalled();
    },
  );

  it('R1.3 / R1.5 / R4.1.3 — tarea con ticket + sólo título → pasa, guarda el título y no consulta el ticket', async () => {
    dada(DESCRIPCION_CLIENTE, true);

    await service.updateTask(TASK_ID, { title: 'Título nuevo' }, USER_ID, ORG_ID);

    expect(prisma.task.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: TASK_ID },
        data: expect.objectContaining({ title: 'Título nuevo', description: undefined }),
      }),
    );
    expect(prisma.ticket.findUnique).not.toHaveBeenCalled();
  });

  it('R1.4 / R4.1.4 — tarea sin ticket + descripción distinta → pasa y la guarda (regresión)', async () => {
    dada('Descripción vieja', false);

    await service.updateTask(TASK_ID, { description: 'Descripción nueva' }, USER_ID, ORG_ID);

    expect(prisma.task.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: TASK_ID },
        data: expect.objectContaining({ description: 'Descripción nueva' }),
      }),
    );
  });
});
