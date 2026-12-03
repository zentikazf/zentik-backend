import { clientSubUserEmail, clientUserEmail, teamInviteEmail } from '../email-templates';

/**
 * O3 del review de #82 — los mails de invitacion escapan lo que elige quien invita.
 *
 * Cualquiera que se registra queda Owner de su org y puede invitar un email nuevo o crearle acceso al
 * portal. El nombre de la org, el suyo, el del rol, el del cliente y hasta la clave que elige viajaban
 * crudos al HTML: un mail desde el dominio de Zentikk con un link del atacante. Con nombres normales
 * la salida no cambia.
 */
describe('Mails de invitacion: escape de lo que elige quien invita (O3 #82)', () => {
  const LINK = '<a href="https://phish.test">Entra aca</a>';
  const ESCAPED = '&lt;a href=&quot;https://phish.test&quot;&gt;Entra aca&lt;/a&gt;';
  const URL = 'https://app.zentikk.test/login';

  const CASES: [string, () => string, number][] = [
    [
      'teamInviteEmail (usuario nuevo)',
      () =>
        teamInviteEmail({
          memberName: 'Nuevo',
          invitedByName: LINK,
          organizationName: LINK,
          roleName: LINK,
          temporaryPassword: LINK,
          loginUrl: URL,
        }),
      4,
    ],
    [
      'clientUserEmail (portal)',
      () =>
        clientUserEmail({
          clientName: LINK,
          organizationName: LINK,
          email: 'cliente@zentikk.test',
          temporaryPassword: LINK,
          portalUrl: URL,
        }),
      3,
    ],
    [
      'clientSubUserEmail (portal)',
      () =>
        clientSubUserEmail({
          userName: 'Usuario',
          clientName: LINK,
          organizationName: LINK,
          email: 'sub@zentikk.test',
          temporaryPassword: LINK,
          portalUrl: URL,
        }),
      4,
    ],
  ];

  it.each(CASES)('%s: no mete el HTML crudo y lo muestra escapado', (_name, render, times) => {
    const html = render();

    expect(html).not.toContain('https://phish.test">');
    expect(html.split(ESCAPED).length - 1).toBe(times);
  });

  it('con nombres normales se leen igual que antes', () => {
    const team = teamInviteEmail({
      memberName: 'Nuevo',
      invitedByName: 'Ana Owner',
      organizationName: 'Onnix',
      roleName: 'Developer',
      temporaryPassword: 'Tmp12345',
      loginUrl: URL,
    });
    const portal = clientSubUserEmail({
      userName: 'Usuario',
      clientName: 'Cliente Uno',
      organizationName: 'Onnix',
      email: 'sub@zentikk.test',
      temporaryPassword: 'Tmp12345',
      portalUrl: URL,
    });

    expect(team).toContain('Te invitaron a Onnix</h2>');
    expect(team).toContain('<strong>Ana Owner</strong> te invito a unirte al equipo como <strong>Developer</strong>.');
    expect(team).toContain('font-size:13px">Tmp12345</code>');
    expect(portal).toContain('Fuiste agregado como usuario de <strong>Cliente Uno</strong> en la plataforma de Onnix.');
    expect(portal).toContain('<strong>Email:</strong> sub@zentikk.test</p>');
  });
});
