import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { EmailInvitationService } from '../email-invitation.service';
import { EmailService } from '../email.service';
import { AsyncEmailDispatcher } from '../async-email-dispatcher.service';
import { AppConfigService } from '../../../config/app.config';
import { existingAccountInviteEmail, teamInviteEmail } from '../email-templates';

/**
 * #82 S2 — a una cuenta existente que suman a una org se le avisa "te sumaron a <org>": entra con
 * su email y su contrasena de siempre. El mail no lleva ninguna clave. El mail del usuario nuevo
 * (con su clave temporal) queda igual.
 */
describe('Mail de invitacion a una cuenta existente (#82 S2)', () => {
  const WEB = 'https://app.zentikk.test';
  const PARAMS = { invitedByName: 'Ana Owner', organizationName: 'Onnix', roleName: 'Developer' };
  let dispatcher: DeepMockProxy<AsyncEmailDispatcher>;
  let service: EmailInvitationService;

  beforeEach(() => {
    dispatcher = mockDeep<AsyncEmailDispatcher>();
    // Cast puntual: el servicio solo lee `webUrl` de la config.
    service = new EmailInvitationService(mockDeep<EmailService>(), dispatcher, { webUrl: WEB } as AppConfigService);
  });

  it('S2: dice "te sumaron a <org>" y que entre con su email y su contrasena de siempre', () => {
    const html = existingAccountInviteEmail({ ...PARAMS, loginUrl: `${WEB}/login` });

    expect(html).toContain('Te sumaron a Onnix');
    expect(html).toContain('Ana Owner');
    expect(html).toContain('Developer');
    expect(html).toContain('tu email y tu contraseña de siempre');
    expect(html).toContain(`href="${WEB}/login"`);
  });

  it('S2: no trae ninguna clave', () => {
    const html = existingAccountInviteEmail({ ...PARAMS, loginUrl: `${WEB}/login` });

    expect(html).not.toMatch(/temporal|<code|credenciales/i);
  });

  it('S2: escapa los nombres que elige quien invita (la org puede ser ajena)', () => {
    const html = existingAccountInviteEmail({
      invitedByName: '<a href="https://phish.test">Soporte</a>',
      organizationName: '<b>Org</b>',
      roleName: 'Dev"',
      loginUrl: `${WEB}/login`,
    });

    expect(html).not.toContain('phish.test">');
    expect(html).not.toContain('<b>Org</b>');
    expect(html).toContain('&lt;b&gt;Org&lt;/b&gt;');
  });

  it('S2: sendExistingAccountInviteEmail lo despacha a la cuenta con el asunto "Te sumaron a <org>"', async () => {
    await service.sendExistingAccountInviteEmail({ email: 'victima@zentikk.test', ...PARAMS });

    expect(dispatcher.dispatch).toHaveBeenCalledTimes(1);
    expect(dispatcher.dispatch).toHaveBeenCalledWith({
      to: 'victima@zentikk.test',
      subject: 'Te sumaron a Onnix',
      html: existingAccountInviteEmail({ ...PARAMS, loginUrl: `${WEB}/login` }),
    });
  });

  it('el mail del usuario nuevo queda igual: asunto, clave temporal y template', async () => {
    await service.sendTeamInviteEmail({
      email: 'nuevo@zentikk.test',
      memberName: 'Nuevo',
      temporaryPassword: 'Tmp12345',
      ...PARAMS,
    });

    const html = teamInviteEmail({ memberName: 'Nuevo', temporaryPassword: 'Tmp12345', loginUrl: `${WEB}/login`, ...PARAMS });
    expect(dispatcher.dispatch).toHaveBeenCalledWith({
      to: 'nuevo@zentikk.test',
      subject: 'Invitacion al equipo de Onnix',
      html,
    });
    expect(html).toContain('Te invitaron a Onnix');
    expect(html).toContain('<strong>Contrasena temporal:</strong>');
    expect(html).toContain('Tmp12345');
  });
});
