import { clientNotificationEmail, welcomeEmail } from '../email-templates';

/**
 * #77 R4.2 — el año del pie de los emails es el de Paraguay.
 *
 * Jest corre con TZ=UTC, como Railway: el 31/12 a las 23:00 de Paraguay el año del servidor ya es el siguiente.
 */
describe('email-templates — año del pie en hora de Paraguay (#77 R4.2)', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2027-01-01T02:00:00Z')); // 31/12/2026 23:00 en Paraguay
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('R4.2 — el pie de los emails de Zentikk dice 2026 el 31/12 a las 23:00 de Paraguay', () => {
    expect(welcomeEmail('Ana', 'https://app.zentikk.com/login')).toContain('&copy; 2026 Zentikk.');
  });

  it('R4.2 — el pie de los emails al cliente del portal también', () => {
    const html = clientNotificationEmail({
      organizationName: 'Onnix',
      organizationLogo: null,
      clientName: 'Cliente',
      contextLine: 'Tu ticket cambió de estado',
      ctaPrimary: { label: 'Ver ticket', url: 'https://portal.zentikk.com/t/1' },
      preferencesUrl: 'https://portal.zentikk.com/preferencias',
    });

    expect(html).toContain('&copy; 2026 Onnix');
  });
});
