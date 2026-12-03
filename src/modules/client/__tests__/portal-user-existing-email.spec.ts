import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ClientService } from '../client.service';
import { CreateClientUserDto } from '../dto/create-client-user.dto';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { EmailInvitationService } from '../../../infrastructure/email/email-invitation.service';
import { OnboardingService } from '../../auth/onboarding/onboarding.service';
import { DuplicateResourceException } from '../../../common/filters/app-exception';
import { mockClientBilling } from './client-billing-rollup.mock';

/**
 * #82 S3 — el acceso al portal de un cliente nunca pisa la contrasena de una cuenta existente.
 *
 * `createClientUser` y `createSubUser` rechazan con 409 un email que ya tiene cuenta, antes de
 * escribir nada. Este spec fija ese rechazo: si alguien lo cambia por "reusar la cuenta", tiene que
 * hacerlo sin tocar sus credenciales (la misma regla que `createMember`).
 */
describe('ClientService — acceso al portal con un email que ya tiene cuenta (#82 S3)', () => {
  let service: ClientService;
  let prisma: DeepMockProxy<PrismaService>;
  let email: DeepMockProxy<EmailInvitationService>;
  let onboarding: DeepMockProxy<OnboardingService>;

  const ORG = 'org-1';
  const CLIENT = 'client-1';
  const DTO: CreateClientUserDto = { name: 'Cualquiera', email: 'Victima@Zentikk.test', password: 'clave-del-atacante' };

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    email = mockDeep<EmailInvitationService>();
    onboarding = mockDeep<OnboardingService>();
    service = new ClientService(
      prisma,
      mockDeep<AuditService>(),
      email,
      onboarding,
      mockClientBilling(),
      mockDeep<EventEmitter2>(),
    );

    prisma.client.findFirst.mockResolvedValue({
      id: CLIENT,
      organizationId: ORG,
      name: 'Cliente Uno',
      userId: null,
    } as never);
    prisma.user.findUnique.mockResolvedValue({ id: 'user-victima', email: 'victima@zentikk.test' } as never);
  });

  const PATHS: [string, (dto: CreateClientUserDto) => Promise<unknown>][] = [
    ['createClientUser', (dto) => service.createClientUser(ORG, CLIENT, dto)],
    ['createSubUser', (dto) => service.createSubUser(ORG, CLIENT, dto)],
  ];

  it.each(PATHS)('%s: email existente → 409 y no escribe usuario, cuenta, membresia ni mail', async (_name, call) => {
    const err = await call(DTO).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(DuplicateResourceException);
    expect((err as DuplicateResourceException).statusCode).toBe(409);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { email: 'victima@zentikk.test' } });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.account.updateMany).not.toHaveBeenCalled();
    expect(prisma.account.update).not.toHaveBeenCalled();
    expect(prisma.account.create).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.organizationMember.create).not.toHaveBeenCalled();
    expect(onboarding.createActivation).not.toHaveBeenCalled();
    expect(email.sendClientUserEmail).not.toHaveBeenCalled();
    expect(email.sendClientSubUserEmail).not.toHaveBeenCalled();
  });
});
