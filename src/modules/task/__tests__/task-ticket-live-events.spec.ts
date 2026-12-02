import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { TaskService } from '../task.service';
import { PrismaService } from '../../../database/prisma.service';
import { ProjectService } from '../../project/project.service';
import { ClientService } from '../../client/client.service';
import { TaskHoursGuardService } from '../task-hours-guard.service';

/**
 * #80 R5.9 (P5 → 5A) — los cambios de una tarea de ticket hechos desde el kanban avisan en vivo a la
 * bandeja. El gateway reenvía a la sala `org:{orgId}` solo los eventos con `organizationId`
 * (tickets.gateway.ts:317).
 *
 * - Asignar la tarea de un ticket Nuevo lo pasa a En curso: ese `ticket.updated` ahora lleva la org.
 * - Cambiar los asignados emite `ticket.assigned` del ticket.
 *
 * Los dos salen después del commit: si la transacción vuelve atrás, no sale ninguno.
 * Prisma MOCKEADO — NUNCA toca DATABASE_URL.
 */
describe('TaskService.updateTask — eventos en vivo del ticket (#80 R5.9)', () => {
  const TASK_ID = 'task-1';
  const TICKET_ID = 'ticket-1';
  const ORG_ID = 'org-1';
  const ACTOR = 'user-actor';

  let prisma: DeepMockProxy<PrismaService>;
  let eventEmitter: DeepMockProxy<EventEmitter2>;
  let service: TaskService;
  /** Eventos `ticket.*` emitidos mientras corría la transacción (tiene que ser 0). */
  let emittedInsideTx: number;

  function ticketEvents() {
    return eventEmitter.emit.mock.calls.filter(([name]) => String(name).startsWith('ticket.'));
  }

  /** La tarea (del proyecto de la org) y su ticket, si tiene. */
  function given(ticket: { status: 'OPEN' | 'IN_PROGRESS' } | null) {
    prisma.task.findFirst.mockResolvedValue({
      id: TASK_ID,
      projectId: 'project-1',
      title: 'Tarea',
      description: null,
      status: 'BACKLOG',
      priority: 'MEDIUM',
      project: { organizationId: ORG_ID },
    } as never);
    prisma.ticket.findUnique.mockResolvedValue(
      (ticket
        ? {
            id: TICKET_ID,
            status: ticket.status,
            firstResponseAt: null,
            title: 'No anda el login',
            projectId: 'project-1',
            clientId: 'client-1',
          }
        : null) as never,
    );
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

    emittedInsideTx = -1;
    // La tx recibe el propio mock. Al terminar el callback se cuenta lo emitido hasta ahí. Cast puntual:
    // `$transaction` está sobrecargado (array | callback) y el mock solo implementa el callback.
    prisma.$transaction.mockImplementation((async (cb: (tx: PrismaService) => Promise<unknown>) => {
      const result = await cb(prisma);
      emittedInsideTx = ticketEvents().length;
      return result;
    }) as never);
    prisma.task.update.mockResolvedValue({ id: TASK_ID } as never);
    prisma.task.findUnique.mockResolvedValue({ id: TASK_ID, title: 'Tarea', status: 'BACKLOG' } as never);
  });

  it('asignar la tarea de un ticket Nuevo: el ticket.updated de En curso lleva organizationId, después del commit', async () => {
    given({ status: 'OPEN' });

    await service.updateTask(TASK_ID, { assigneeIds: ['user-2'] }, ACTOR, ORG_ID);

    expect(emittedInsideTx).toBe(0);
    const updated = ticketEvents().filter(([name]) => name === 'ticket.updated');
    expect(updated).toHaveLength(1);
    // El payload de antes más la org, nada más: las notificaciones de `ticket.updated` siguen iguales.
    expect(updated[0][1]).toEqual({
      ticketId: TICKET_ID,
      title: 'No anda el login',
      status: 'IN_PROGRESS',
      projectId: 'project-1',
      clientId: 'client-1',
      organizationId: ORG_ID,
    });
  });

  it('cambiar los asignados emite un solo ticket.assigned con la org y la tarea, después del commit', async () => {
    given({ status: 'IN_PROGRESS' });

    await service.updateTask(TASK_ID, { assigneeIds: ['user-2', 'user-3'] }, ACTOR, ORG_ID);

    expect(emittedInsideTx).toBe(0);
    expect(ticketEvents()).toHaveLength(1);
    const [name, payload] = ticketEvents()[0];
    expect(name).toBe('ticket.assigned');
    expect(payload).toMatchObject({
      ticketId: TICKET_ID,
      taskId: TASK_ID,
      organizationId: ORG_ID,
      userId: ACTOR,
    });
    // Sin `newAssigneeId` a propósito: el aviso "Te asignaron un ticket" es del flujo del ticket, y
    // desde el kanban nunca salió. Este evento es solo para refrescar la bandeja.
    expect(payload).not.toHaveProperty('newAssigneeId');
  });

  it('quitar todos los asignados también avisa: el ticket pasa a Sin asignar', async () => {
    given({ status: 'IN_PROGRESS' });

    await service.updateTask(TASK_ID, { assigneeIds: [] }, ACTOR, ORG_ID);

    expect(ticketEvents()).toEqual([
      ['ticket.assigned', expect.objectContaining({ ticketId: TICKET_ID, organizationId: ORG_ID })],
    ]);
  });

  it('como antes: asignar pasa el ticket Nuevo a En curso con su primera respuesta; quitar todos no lo mueve', async () => {
    given({ status: 'OPEN' });
    await service.updateTask(TASK_ID, { assigneeIds: ['user-2'] }, ACTOR, ORG_ID);

    expect(prisma.ticket.update).toHaveBeenCalledTimes(1);
    expect(prisma.ticket.update).toHaveBeenCalledWith({
      where: { id: TICKET_ID },
      data: { status: 'IN_PROGRESS', firstResponseAt: expect.any(Date) },
    });

    prisma.ticket.update.mockClear();
    given({ status: 'OPEN' });
    await service.updateTask(TASK_ID, { assigneeIds: [] }, ACTOR, ORG_ID);

    expect(prisma.ticket.update).not.toHaveBeenCalled();
  });

  it('una tarea sin ticket no emite eventos de ticket', async () => {
    given(null);

    await service.updateTask(TASK_ID, { assigneeIds: ['user-2'] }, ACTOR, ORG_ID);

    expect(ticketEvents()).toEqual([]);
  });

  it('un cambio sin assigneeIds no emite eventos de ticket ni consulta el ticket', async () => {
    given({ status: 'IN_PROGRESS' });

    await service.updateTask(TASK_ID, { title: 'Otro título' }, ACTOR, ORG_ID);

    expect(ticketEvents()).toEqual([]);
    expect(prisma.ticket.findUnique).not.toHaveBeenCalled();
  });

  it('si la transacción vuelve atrás, no sale ningún evento de ticket', async () => {
    given({ status: 'OPEN' });
    prisma.taskAssignment.createMany.mockRejectedValue(new Error('rollback'));

    await expect(
      service.updateTask(TASK_ID, { assigneeIds: ['user-2'] }, ACTOR, ORG_ID),
    ).rejects.toThrow('rollback');

    expect(ticketEvents()).toEqual([]);
  });
});
