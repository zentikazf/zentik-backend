import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { NotificationService } from './notification.service';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class NotificationListener {
  private readonly logger = new Logger(NotificationListener.name);

  constructor(
    private readonly notificationService: NotificationService,
    private readonly prisma: PrismaService,
  ) {}

  @OnEvent('task.assigned')
  async handleTaskAssigned(event: {
    taskId: string;
    taskTitle: string;
    assigneeId: string;
    assignedById: string;
    projectId: string;
  }) {
    this.logger.log(`Evento task.assigned recibido para tarea ${event.taskId}`);

    await this.notificationService.create({
      userId: event.assigneeId,
      type: 'TASK_ASSIGNED',
      title: 'Nueva tarea asignada',
      body: `Se te ha asignado la tarea "${event.taskTitle}"`,
      metadata: {
        taskId: event.taskId,
        projectId: event.projectId,
        assignedById: event.assignedById,
      },
    });
  }

  @OnEvent('task.completed')
  async handleTaskCompleted(event: {
    taskId: string;
    taskTitle: string;
    completedById: string;
    projectId: string;
  }) {
    this.logger.log(`Evento task.completed recibido para tarea ${event.taskId}`);

    await this.notificationService.notifyProjectManagers(event.projectId, {
      type: 'TASK_COMPLETED',
      title: 'Tarea completada',
      body: `La tarea "${event.taskTitle}" ha sido completada`,
      metadata: {
        taskId: event.taskId,
        projectId: event.projectId,
        completedById: event.completedById,
      },
    });
  }

  @OnEvent('sprint.started')
  async handleSprintStarted(event: {
    sprintId: string;
    sprintName: string;
    projectId: string;
    startedById: string;
  }) {
    this.logger.log(`Evento sprint.started recibido para sprint ${event.sprintId}`);

    await this.notificationService.notifyProjectManagers(event.projectId, {
      type: 'SPRINT_STARTED',
      title: 'Sprint iniciado',
      body: `El sprint "${event.sprintName}" ha comenzado`,
      metadata: {
        sprintId: event.sprintId,
        projectId: event.projectId,
        startedById: event.startedById,
      },
    });
  }

  @OnEvent('user.mentioned')
  async handleUserMentioned(event: {
    mentionedUserId: string;
    mentionedById: string;
    mentionedByName: string;
    context: string;
    contextId: string;
    projectId?: string;
  }) {
    this.logger.log(
      `Evento user.mentioned recibido: usuario ${event.mentionedUserId} mencionado por ${event.mentionedById}`,
    );

    await this.notificationService.create({
      userId: event.mentionedUserId,
      type: 'MENTION',
      title: 'Te han mencionado',
      body: `${event.mentionedByName} te ha mencionado en ${event.context}`,
      metadata: {
        mentionedById: event.mentionedById,
        context: event.context,
        contextId: event.contextId,
        projectId: event.projectId,
      },
    });
  }

  // ============================================
  // APPROVAL EVENTS
  // ============================================

  @OnEvent('task.approval.requested')
  async handleTaskApprovalRequested(event: {
    taskId: string;
    taskTitle: string;
    projectId: string;
    userId: string;
  }) {
    this.logger.log(`Aprobación solicitada para tarea ${event.taskId}`);

    await this.notificationService.notifyProjectResponsible(event.projectId, {
      type: 'TASK_APPROVAL_REQUESTED',
      title: 'Tarea pendiente de aprobación',
      body: `La tarea "${event.taskTitle}" está lista para revisión y necesita tu aprobación para pasar a Deploy`,
      metadata: {
        taskId: event.taskId,
        projectId: event.projectId,
        requestedById: event.userId,
      },
    });
  }

  @OnEvent('task.approval.approved')
  async handleTaskApprovalApproved(event: {
    taskId: string;
    taskTitle: string;
    projectId: string;
    userId: string;
  }) {
    this.logger.log(`Tarea ${event.taskId} aprobada`);

    await this.notificationService.notifyTaskAssignees(event.taskId, {
      type: 'TASK_APPROVAL_APPROVED',
      title: 'Tarea aprobada',
      body: `Tu tarea "${event.taskTitle}" fue aprobada y movida a Deploy`,
      metadata: {
        taskId: event.taskId,
        projectId: event.projectId,
        approvedById: event.userId,
      },
    });
  }

  @OnEvent('task.approval.rejected')
  async handleTaskApprovalRejected(event: {
    taskId: string;
    taskTitle: string;
    projectId: string;
    userId: string;
    reason?: string;
    reviewAttempts: number;
  }) {
    this.logger.log(`Tarea ${event.taskId} rechazada (intento #${event.reviewAttempts})`);

    await this.notificationService.notifyTaskAssignees(event.taskId, {
      type: 'TASK_APPROVAL_REJECTED',
      title: 'Tarea rechazada',
      body: `Tu tarea "${event.taskTitle}" fue rechazada y devuelta a Desarrollo.${event.reason ? ` Motivo: ${event.reason}` : ''} (Intento #${event.reviewAttempts})`,
      metadata: {
        taskId: event.taskId,
        projectId: event.projectId,
        rejectedById: event.userId,
        reason: event.reason,
        reviewAttempts: event.reviewAttempts,
      },
    });
  }

  // ============================================
  // ALCANCE EVENTS
  // ============================================

  @OnEvent('alcance.submitted')
  async handleAlcanceSubmitted(event: { projectId: string; project: any }) {
    this.logger.log(`Alcance enviado para aprobación en proyecto ${event.projectId}`);

    // Notify client user if exists
    if (event.project.clientId) {
      const client = await this.prisma.client.findUnique({
        where: { id: event.project.clientId },
        select: { userId: true },
      });

      if (client?.userId) {
        await this.notificationService.create({
          userId: client.userId,
          type: 'ALCANCE_SUBMITTED',
          title: 'Alcance pendiente de aprobación',
          body: `El alcance del proyecto "${event.project.name}" está listo para tu revisión`,
          metadata: { projectId: event.projectId },
        });
      }
    }
  }

  @OnEvent('alcance.approved')
  async handleAlcanceApproved(event: { projectId: string; project: any }) {
    this.logger.log(`Alcance aprobado en proyecto ${event.projectId}`);

    await this.notificationService.notifyProjectResponsible(event.projectId, {
      type: 'ALCANCE_APPROVED',
      title: 'Alcance aprobado',
      body: `El alcance del proyecto "${event.project.name}" ha sido aprobado por el cliente`,
      metadata: { projectId: event.projectId },
    });
  }

  @OnEvent('alcance.rejected')
  async handleAlcanceRejected(event: { projectId: string; project: any }) {
    this.logger.log(`Alcance rechazado en proyecto ${event.projectId}`);

    await this.notificationService.notifyProjectResponsible(event.projectId, {
      type: 'ALCANCE_REJECTED',
      title: 'Alcance rechazado',
      body: `El alcance del proyecto "${event.project.name}" ha sido rechazado por el cliente`,
      metadata: { projectId: event.projectId },
    });
  }

  // ============================================
  // TASK UPDATES → Notify responsible
  // ============================================

  @OnEvent('task.updated')
  async handleTaskUpdated(event: {
    taskId: string;
    taskTitle?: string;
    projectId: string;
    userId: string;
  }) {
    if (!event.projectId) return;

    await this.notificationService.notifyProjectResponsible(event.projectId, {
      type: 'TASK_UPDATED',
      title: 'Tarea actualizada',
      body: `La tarea "${event.taskTitle || event.taskId}" ha sido actualizada`,
      metadata: {
        taskId: event.taskId,
        projectId: event.projectId,
        updatedById: event.userId,
      },
    });
  }

  @OnEvent('meeting.created')
  async handleMeetingCreated(event: {
    meetingId: string;
    title: string;
    date: Date;
    projectId: string;
    notifyClient: boolean;
    createdById: string;
  }) {
    if (!event.notifyClient) return;

    try {
      const project = await this.prisma.project.findUnique({
        where: { id: event.projectId },
        select: { name: true, client: { select: { userId: true, name: true } } },
      });

      if (project?.client?.userId) {
        await this.notificationService.create({
          userId: project.client.userId,
          type: 'MEETING_SCHEDULED',
          title: 'Reunión programada',
          body: `Se ha programado la reunión "${event.title}" para el proyecto "${project.name}"`,
          metadata: {
            meetingId: event.meetingId,
            projectId: event.projectId,
            date: event.date,
          },
        });
      }
    } catch (err: any) {
      this.logger.error(`Error notifying client about meeting: ${err?.message}`);
    }
  }

  // ============================================
  // SUGGESTION EVENTS
  // ============================================

  @OnEvent('suggestion.created')
  async handleSuggestionCreated(event: {
    suggestionId: string;
    title: string;
    projectId: string;
    clientName: string;
  }) {
    this.logger.log(`Sugerencia creada: ${event.suggestionId} en proyecto ${event.projectId}`);

    try {
      const project = await this.prisma.project.findUnique({
        where: { id: event.projectId },
        select: {
          name: true,
          responsibleId: true,
          organizationId: true,
        },
      });

      if (!project) return;

      const notificationData = {
        type: 'SUGGESTION_RECEIVED' as const,
        title: 'Nueva sugerencia del cliente',
        body: `${event.clientName} ha enviado la sugerencia "${event.title}" en el proyecto "${project.name}"`,
        metadata: {
          suggestionId: event.suggestionId,
          projectId: event.projectId,
        },
      };

      // Notify project responsible
      if (project.responsibleId) {
        await this.notificationService.create({
          userId: project.responsibleId,
          ...notificationData,
        });
      }

      // Notify Product Owners in the organization
      const poMembers = await this.prisma.organizationMember.findMany({
        where: {
          organizationId: project.organizationId,
          role: { name: 'Product Owner' },
          userId: { not: project.responsibleId ?? undefined },
        },
        select: { userId: true },
      });

      await Promise.all(
        poMembers.map((member) =>
          this.notificationService.create({
            userId: member.userId,
            ...notificationData,
          }),
        ),
      );
    } catch (err: any) {
      this.logger.error(`Error notifying about suggestion: ${err?.message}`);
    }
  }

  // ============================================
  // TICKET EVENTS
  // ============================================

  // Roles que SIEMPRE reciben notificacion de ticket nuevo, independiente de
  // si el proyecto tiene responsible asignado. Garantiza que nunca se pierda
  // un aviso por falta de configuracion del proyecto.
  private static readonly TICKET_NOTIFY_ROLES = [
    'Owner',
    'Product Owner',
    'Project Manager',
    'Developer',
  ];

  @OnEvent('ticket.created')
  async handleTicketCreated(event: {
    ticketId: string;
    title: string;
    category: string;
    projectId: string;
    clientName: string;
    userId?: string; // actor que creo el ticket (cliente del portal usualmente)
  }) {
    this.logger.log(`Ticket creado: ${event.ticketId}`);

    try {
      const project = await this.prisma.project.findUnique({
        where: { id: event.projectId },
        select: { responsibleId: true, organizationId: true },
      });

      if (!project) return;

      // Union de destinatarios: responsible del proyecto + members con rol literal
      // en TICKET_NOTIFY_ROLES. Se hace en un solo query y luego se dedupe.
      const roleMembers = await this.prisma.organizationMember.findMany({
        where: {
          organizationId: project.organizationId,
          role: { name: { in: NotificationListener.TICKET_NOTIFY_ROLES } },
        },
        select: { userId: true },
      });

      const targets = new Set<string>();
      if (project.responsibleId) targets.add(project.responsibleId);
      for (const m of roleMembers) targets.add(m.userId);

      // Excluir al actor que creo el ticket (evita autonotificacion si por
      // alguna razon esta en la org como team y cumple algun rol).
      if (event.userId) targets.delete(event.userId);

      if (targets.size === 0) {
        this.logger.warn(
          `Ticket ${event.ticketId} en proyecto ${event.projectId} sin destinatarios para notificacion`,
        );
        return;
      }

      const notificationData = {
        type: 'TICKET_CREATED' as const,
        title: 'Nuevo ticket de soporte',
        body: `${event.clientName} ha creado el ticket "${event.title}"`,
        metadata: { ticketId: event.ticketId, projectId: event.projectId },
      };

      await Promise.all(
        Array.from(targets).map((userId) =>
          this.notificationService.create({ userId, ...notificationData }),
        ),
      );
    } catch (err: any) {
      this.logger.error(`Error notifying about ticket creation: ${err?.message}`);
    }
  }

  // ============================================
  // SLA EVENTS
  // ============================================

  @OnEvent('sla.breached')
  async handleSlaBreach(event: {
    ticketId: string;
    title: string;
    type: 'response' | 'resolution';
    organizationId: string;
    projectId: string;
  }) {
    this.logger.warn(`SLA ${event.type} breached for ticket ${event.ticketId}`);

    const typeLabel = event.type === 'response' ? 'respuesta' : 'resolución';

    try {
      await this.notificationService.notifyProjectManagers(event.projectId, {
        type: 'SLA_BREACHED',
        title: `SLA de ${typeLabel} vencido`,
        body: `El ticket "${event.title}" ha excedido el tiempo de ${typeLabel} permitido`,
        metadata: { ticketId: event.ticketId, slaType: event.type },
      });
    } catch (err: any) {
      this.logger.error(`Error notifying SLA breach: ${err?.message}`);
    }
  }

  @OnEvent('sla.warning')
  async handleSlaWarning(event: {
    ticketId: string;
    title: string;
    type: 'response' | 'resolution';
    organizationId: string;
    projectId: string;
    progress: number;
  }) {
    this.logger.log(`SLA warning at ${event.progress}% for ticket ${event.ticketId}`);

    try {
      await this.notificationService.notifyProjectManagers(event.projectId, {
        type: 'SLA_BREACH_WARNING',
        title: 'Advertencia de SLA',
        body: `El ticket "${event.title}" está al ${event.progress}% del tiempo de respuesta permitido`,
        metadata: { ticketId: event.ticketId, slaType: event.type, progress: event.progress },
      });
    } catch (err: any) {
      this.logger.error(`Error notifying SLA warning: ${err?.message}`);
    }
  }

  // ============================================
  // PROJECT DEVELOPMENT STARTED
  // ============================================

  @OnEvent('project.development.started')
  async handleProjectDevelopmentStarted(event: {
    projectId: string;
    projectName: string;
    organizationId: string;
    clientId?: string;
  }) {
    this.logger.log(`Proyecto ${event.projectId} pasó a Desarrollo`);

    if (!event.clientId) return;

    try {
      const client = await this.prisma.client.findUnique({
        where: { id: event.clientId },
        select: { userId: true },
      });

      if (client?.userId) {
        await this.notificationService.create({
          userId: client.userId,
          type: 'PROJECT_DEVELOPMENT_STARTED',
          title: 'Tu proyecto ha comenzado la fase de desarrollo',
          body: `El proyecto "${event.projectName}" ha iniciado su fase de desarrollo`,
          metadata: { projectId: event.projectId },
        });
      }
    } catch (err: any) {
      this.logger.error(`Error notifying project development started: ${err?.message}`);
    }
  }

  // ============================================
  // CLIENT DOCUMENT SHARED
  // ============================================
  // Movido desde notification-push.listener.ts para que dispare in-app + push + email
  // unificadamente via NotificationService.create() en vez de solo push directo.

  @OnEvent('document.shared')
  async handleDocumentShared(event: {
    fileId: string;
    fileName: string;
    projectId: string;
    projectName: string;
    clientId: string;
    organizationId: string;
    sharedById: string;
  }) {
    try {
      // Resolver users del cliente: el "owner" (Client.userId) + sub-users (User.clientId)
      const client = await this.prisma.client.findUnique({
        where: { id: event.clientId },
        select: {
          userId: true,
          users: { select: { id: true } },
        },
      });
      if (!client) return;

      const targetUserIds = new Set<string>();
      if (client.userId) targetUserIds.add(client.userId);
      for (const u of client.users) targetUserIds.add(u.id);

      if (targetUserIds.size === 0) {
        this.logger.warn(
          `Cliente ${event.clientId} sin usuarios asociados, no se notifica documento compartido`,
        );
        return;
      }

      await Promise.all(
        Array.from(targetUserIds).map((userId) =>
          this.notificationService.create({
            userId,
            type: 'CLIENT_DOCUMENT_SHARED',
            title: 'Nuevo documento compartido',
            body: `${event.projectName} · ${event.fileName}`,
            metadata: {
              fileId: event.fileId,
              projectId: event.projectId,
              projectName: event.projectName,
              fileName: event.fileName,
            },
          }),
        ),
      );
    } catch (err: any) {
      this.logger.error(`Error notifying document shared: ${err?.message ?? err}`);
    }
  }

  // ============================================
  // COMMENT EVENTS
  // ============================================
  // Notifica a los assignees de la task cuando alguien comenta. NO notifica al
  // autor del propio comentario.

  @OnEvent('comment.created')
  async handleCommentCreated(event: {
    type?: string;
    entity?: string;
    entityId?: string;
    organizationId?: string;
    userId?: string;
    data?: { taskId?: string; content?: string };
  }) {
    const taskId = event.data?.taskId;
    const authorId = event.userId;
    const content = event.data?.content ?? '';
    if (!taskId || !authorId) return;

    try {
      const [task, author] = await Promise.all([
        this.prisma.task.findUnique({
          where: { id: taskId },
          select: {
            title: true,
            projectId: true,
            assignments: { select: { userId: true } },
          },
        }),
        this.prisma.user.findUnique({
          where: { id: authorId },
          select: { name: true },
        }),
      ]);

      if (!task) return;

      const targets = task.assignments
        .map((a) => a.userId)
        .filter((id) => id !== authorId);

      if (targets.length === 0) return;

      const authorName = author?.name ?? 'Alguien';
      const preview = content.length > 120 ? `${content.slice(0, 120)}…` : content;

      await Promise.all(
        targets.map((userId) =>
          this.notificationService.create({
            userId,
            type: 'COMMENT_ADDED',
            title: `${authorName} comentó en "${task.title}"`,
            body: preview || 'Hizo un comentario en una tarea donde estás asignado.',
            metadata: {
              taskId,
              projectId: task.projectId,
              commentId: event.entityId,
              authorId,
            },
          }),
        ),
      );
    } catch (err: any) {
      this.logger.error(`Error notifying comment.created: ${err?.message ?? err}`);
    }
  }

  @OnEvent('ticket.updated')
  async handleTicketUpdated(event: {
    ticketId: string;
    title?: string;
    previousStatus?: string;
    status?: string;
    projectId?: string;
    clientId?: string;
    organizationId?: string;
    userId?: string; // actor (viene del domainEvent helper)
    metadata?: Record<string, unknown>;
  }) {
    // Solo notificar si hubo cambio de estado real
    if (!event.status || event.status === event.previousStatus) return;

    this.logger.log(`Ticket actualizado: ${event.ticketId} status=${event.status}`);

    const STATUS_LABELS: Record<string, string> = {
      OPEN: 'Abierto',
      IN_PROGRESS: 'En progreso',
      IN_REVIEW: 'En revision',
      RESOLVED: 'Resuelto',
      CLOSED: 'Cerrado',
      WAITING_CLIENT: 'Esperando al cliente',
    };

    try {
      const ticket = await this.prisma.ticket.findUnique({
        where: { id: event.ticketId },
        select: {
          title: true,
          createdByUserId: true,
          client: { select: { userId: true } },
          task: { select: { assignments: { select: { userId: true } } } },
        },
      });
      if (!ticket) return;

      const title = ticket.title ?? event.title ?? 'Ticket';
      const statusLabel = STATUS_LABELS[event.status] || event.status;
      const targets = new Set<string>();

      // 1) Cliente owner del ticket
      if (ticket.client?.userId) targets.add(ticket.client.userId);
      // 2) Creador del ticket (si fue user de equipo)
      if (ticket.createdByUserId) targets.add(ticket.createdByUserId);
      // 3) Asignado actual a la task
      for (const a of ticket.task?.assignments ?? []) targets.add(a.userId);

      // No notificar al actor que disparo el cambio
      if (event.userId) targets.delete(event.userId);
      // esperando-cliente (TKWAIT-R9): el cierre por inactividad ya mandó su propio aviso a
      // estos usuarios; el genérico "Ticket actualizado … Cerrado" sería un duplicado.
      const notified = event.metadata?.notifiedUserIds;
      if (Array.isArray(notified)) for (const id of notified) targets.delete(id);

      await Promise.all(
        Array.from(targets).map((userId) =>
          this.notificationService.create({
            userId,
            type: 'TICKET_UPDATED',
            title: 'Ticket actualizado',
            body: `"${title}" cambio a estado: ${statusLabel}`,
            metadata: {
              ticketId: event.ticketId,
              status: event.status,
              previousStatus: event.previousStatus,
            },
          }),
        ),
      );
    } catch (err: any) {
      this.logger.error(`Error notifying about ticket update: ${err?.message}`);
    }
  }

  @OnEvent('ticket.assigned')
  async handleTicketAssigned(event: {
    ticketId: string;
    taskId?: string;
    previousAssigneeId?: string | null;
    newAssigneeId?: string | null;
    organizationId?: string;
    userId?: string; // actor (viene del domainEvent helper)
  }) {
    // Solo notificar si hay nuevo assignee y es distinto al anterior
    if (!event.newAssigneeId || event.newAssigneeId === event.previousAssigneeId) return;
    // No notificar al usuario si se asigno a si mismo
    if (event.newAssigneeId === event.userId) return;

    this.logger.log(`Ticket asignado: ${event.ticketId} -> ${event.newAssigneeId}`);

    try {
      const ticket = await this.prisma.ticket.findUnique({
        where: { id: event.ticketId },
        select: { title: true, ticketNumber: true, projectId: true },
      });
      if (!ticket) return;

      const tag = ticket.ticketNumber ? `#${ticket.ticketNumber} ` : '';

      await this.notificationService.create({
        userId: event.newAssigneeId,
        type: 'TASK_ASSIGNED',
        title: 'Te asignaron un ticket',
        body: `${tag}${ticket.title}`,
        metadata: {
          ticketId: event.ticketId,
          taskId: event.taskId,
          projectId: ticket.projectId,
        },
      });
    } catch (err: any) {
      this.logger.error(`Error notifying ticket assignment: ${err?.message}`);
    }
  }
}
