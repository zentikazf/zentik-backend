import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AuthService } from '../auth.service';
import { PrismaService } from '../../../database/prisma.service';
import { OrganizationService } from '../../organization/organization.service';
import { EmailInvitationService } from '../../../infrastructure/email/email-invitation.service';
import { DuplicateResourceException } from '../../../common/filters/app-exception';

/**
 * #82 S3 — `POST /auth/register` con un email que ya tiene cuenta no toca esa cuenta.
 *
 * El registro sigue vivo (S4: no se apaga). Este spec fija que, ante un email existente, responde
 * 409 antes de escribir nada: ni contrasena, ni usuario, ni organizacion, ni sesion.
 */
describe('AuthService.register — email que ya tiene cuenta (#82 S3)', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let orgService: DeepMockProxy<OrganizationService>;
  let service: AuthService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    orgService = mockDeep<OrganizationService>();
    service = new AuthService(prisma, mockDeep<EventEmitter2>(), orgService, mockDeep<EmailInvitationService>());
    prisma.user.findUnique.mockResolvedValue({ id: 'user-victima', email: 'victima@zentikk.test' } as never);
  });

  it('409 y no escribe cuenta, usuario, organizacion ni sesion', async () => {
    const err = await service
      .register({ email: 'Victima@Zentikk.test', name: 'Atacante', password: 'clave-del-atacante' })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(DuplicateResourceException);
    expect((err as DuplicateResourceException).statusCode).toBe(409);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { email: 'victima@zentikk.test' } });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.account.updateMany).not.toHaveBeenCalled();
    expect(prisma.account.create).not.toHaveBeenCalled();
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(orgService.create).not.toHaveBeenCalled();
    expect(prisma.session.create).not.toHaveBeenCalled();
  });
});
