import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { ChatController } from './chat.controller';
import { ChatGateway } from './chat.gateway';
import { ChannelService, MessageService } from './chat.service';
import { SessionValidityModule } from '../auth/session-validity.module';
import { OutboxModule } from '../sync/outbox.module';
import { TicketEventsService } from '../ticket/ticket-events.service';

@Module({
  // SessionValidityModule (#19 ALTO-2): ChatGateway revalida la sesion en vivo
  // (heartbeat @Interval + assertLiveSession). No introduce ciclo: el modulo
  // solo importa PrismaModule.
  // OutboxModule (#50 D5): MessageService encola COMMENT_ADDED en la tx del
  // mensaje. Es el modulo minimo de sync (solo provee OutboxService), asi que no
  // arrastra el cron/controller ni AuthModule — sin ciclos en el grafo, misma
  // instancia que usan TicketModule y PortalModule.
  imports: [PrismaModule, SessionValidityModule, OutboxModule],
  controllers: [ChatController],
  // TicketEventsService (esperando-cliente, TKWAIT-R18): MessageService escribe el
  // STATUS_CHANGE cuando la respuesta del cliente saca un ticket de la espera. Va
  // como provider LOCAL y no importando TicketModule: TicketModule ya importa
  // ChatModule (#43), asi que el import cerraria el ciclo Chat → Ticket → Chat.
  // Mismo criterio que los guards de SlaModule: el service no tiene estado y solo
  // depende de PrismaService, asi que una segunda instancia se comporta identico.
  // La alternativa (forwardRef) esconderia el ciclo en vez de evitarlo.
  providers: [ChatGateway, ChannelService, MessageService, TicketEventsService],
  exports: [ChannelService, MessageService, ChatGateway],
})
export class ChatModule {}
