import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AppConfigModule } from '../../config/config.module';
import { TicketController } from './ticket.controller';
import { TicketService } from './ticket.service';
import { TicketEventsService } from './ticket-events.service';
import { TicketSyncListener } from './ticket-sync.listener';
import { TicketsGateway } from './tickets.gateway';
import { SlaCronService } from './sla-cron.service';
import { OutboxModule } from '../sync/outbox.module';
import { SessionValidityModule } from '../auth/session-validity.module';
import { TaskHoursGuardModule } from '../task/task-hours-guard.module';
import { TicketClassificationGuardModule } from './ticket-classification-guard.module';
import { SlaModule } from '../sla/sla.module';
import { ChatModule } from '../chat/chat.module';
import { NotificationModule } from '../notification/notification.module';
import { NotificationPushModule } from '../notification-push/notification-push.module';
import { TicketWaitingCronService } from './ticket-waiting-cron.service';

@Module({
  // ScheduleModule.forRoot() se movio a AppModule (#19 ALTO-2): debe ser unico y
  // global para no registrar un segundo explorer ni colisionar nombres de
  // interval. SlaCronService (@Cron) y los @Interval de los gateways se
  // descubren igual desde el forRoot global.
  // SessionValidityModule (#19 ALTO-2): TicketsGateway revalida la sesion en vivo.
  // SlaModule (#42 Fase 1): expone SlaResolverService para la cascada de SLA. La
  // dependencia es unidireccional (sla NO importa ticket) → sin ciclo.
  imports: [
    PrismaModule,
    AppConfigModule,
    OutboxModule,
    SessionValidityModule,
    TaskHoursGuardModule,
    // #44: gate de tipificación, inyectado en TicketService (updateTicket + sync).
    // Módulo standalone (mismo patrón anti-ciclo que TaskHoursGuardModule).
    TicketClassificationGuardModule,
    SlaModule,
    // #43 R2.4: TicketSyncListener escribe el mensaje de sistema al reabrir por
    // rechazo. ChatModule solo importa PrismaModule + SessionValidityModule →
    // Ticket → Chat es acíclico (Chat no importa Ticket).
    ChatModule,
    // esperando-cliente (T7): TicketWaitingCronService avisa al cliente con
    // NotificationService (in-app) y NotificationEmailService (mail). Ninguno de los dos
    // modulos importa TicketModule (Notification → Chat + NotificationPush) → sin ciclo.
    NotificationModule,
    NotificationPushModule,
  ],
  controllers: [TicketController],
  providers: [
    TicketService,
    TicketEventsService,
    TicketSyncListener,
    TicketsGateway,
    SlaCronService,
    TicketWaitingCronService,
  ],
  exports: [TicketService, TicketEventsService, TicketsGateway],
})
export class TicketModule {}
