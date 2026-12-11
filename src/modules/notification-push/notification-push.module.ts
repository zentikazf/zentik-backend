import { Module } from '@nestjs/common';
import { EmailModule } from '../../infrastructure/email/email.module';
import { NotificationPushService } from './notification-push.service';
import { NotificationEmailService } from './notification-email.service';
import { NotificationPushController } from './notification-push.controller';
import { NotificationPreferencesController } from './notification-preferences.controller';
import { NotificationPushListener } from './notification-push.listener';

@Module({
  // NotificationEmailService usa EmailService y AsyncEmailDispatcher. EmailModule es @Global
  // (AppModule lo importa), pero declararlo deja al modulo autosuficiente cuando otro lo
  // importa (TicketModule, esperando-cliente T7). Mismo modulo estatico → misma instancia.
  imports: [EmailModule],
  controllers: [NotificationPushController, NotificationPreferencesController],
  providers: [NotificationPushService, NotificationEmailService, NotificationPushListener],
  exports: [NotificationPushService, NotificationEmailService],
})
export class NotificationPushModule {}
