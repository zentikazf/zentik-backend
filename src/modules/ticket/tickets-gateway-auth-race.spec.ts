import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { Socket } from 'socket.io';
import { TicketsGateway } from './tickets.gateway';
import { PrismaService } from '../../database/prisma.service';
import { AppConfigService } from '../../config/app.config';
import { SessionValidityService } from '../auth/session-validity.service';

/**
 * B3 (#80 T2c): `tickets:join-org` que llega mientras `handleConnection` todavia
 * autentica. Nest llama a handleConnection sin esperarla y el cliente recibe
 * `connect` en el acto, asi que el front pide la sala antes de que la sesion este
 * en el socket. El handler tiene que esperar la autenticacion en curso.
 *
 * Prisma + SessionValidityService MOCKEADOS — NUNCA tocan DATABASE_URL (prod).
 */
describe('TicketsGateway — join-org y autenticacion en curso (B3 #80)', () => {
  const ORG_ID = 'org-1';
  const USER_ID = 'user-1';
  const SESSION_ID = 'sess-1';
  const SESSION = {
    id: SESSION_ID,
    userId: USER_ID,
    ipAddress: null,
    userAgent: null,
    user: { id: USER_ID, name: 'Ana' },
  };

  let prisma: DeepMockProxy<PrismaService>;
  let sessionValidity: DeepMockProxy<SessionValidityService>;
  let gateway: TicketsGateway;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    sessionValidity = mockDeep<SessionValidityService>();
    gateway = new TicketsGateway(prisma, mockDeep<AppConfigService>(), sessionValidity);

    sessionValidity.isSessionLive.mockResolvedValue(true);
    prisma.organizationMember.findFirst.mockResolvedValue({ id: 'member-1' } as never);
  });

  /** Socket recien conectado: trae el handshake y todavia no tiene sesion. */
  function makeConnectingClient(auth: Record<string, unknown> = { token: 'tok-1' }): Socket {
    return {
      id: 'sock-1',
      handshake: { auth, headers: {}, address: '127.0.0.1' },
      data: {},
      emit: jest.fn(),
      disconnect: jest.fn(),
      join: jest.fn(),
    } as unknown as Socket;
  }

  /** La DB devuelve la sesion recien cuando el test lo decide: autenticacion en curso. */
  function pendingSessionLookup(): (session: typeof SESSION | null) => void {
    let resolve!: (session: typeof SESSION | null) => void;
    prisma.session.findFirst.mockReturnValue(
      new Promise<typeof SESSION | null>((r) => (resolve = r)) as never,
    );
    return (session) => resolve(session);
  }

  describe('join-org que llega antes de que termine la autenticacion', () => {
    it('sesion valida y miembro → entra a la sala de la org (no "Sesión expirada")', async () => {
      const resolveSession = pendingSessionLookup();
      const client = makeConnectingClient();

      const connecting = gateway.handleConnection(client);
      const ack = gateway.handleJoinOrg(client, { orgId: ORG_ID });
      resolveSession(SESSION);
      await connecting;

      await expect(ack).resolves.toEqual({ success: true });
      expect(client.join).toHaveBeenCalledWith(`org:${ORG_ID}`);
      expect(prisma.organizationMember.findFirst).toHaveBeenCalledWith({
        where: { userId: USER_ID, organizationId: ORG_ID },
        select: { id: true },
      });
      expect(client.disconnect).not.toHaveBeenCalled();
    });

    it('sesion invalida o vencida (la DB no la encuentra) → rechaza, desconecta y no entra a la sala', async () => {
      const resolveSession = pendingSessionLookup();
      const client = makeConnectingClient();

      const connecting = gateway.handleConnection(client);
      const ack = gateway.handleJoinOrg(client, { orgId: ORG_ID });
      resolveSession(null);
      await connecting;

      await expect(ack).resolves.toEqual({ success: false, error: 'Sesión expirada' });
      expect(client.emit).toHaveBeenCalledWith('auth:error', { code: 'INVALID_SESSION' });
      expect(client.disconnect).toHaveBeenCalledWith(true);
      expect(client.join).not.toHaveBeenCalled();
      expect(prisma.organizationMember.findFirst).not.toHaveBeenCalled();
    });

    it('sesion revocada al revalidar → session:expired, desconecta y no entra a la sala', async () => {
      sessionValidity.isSessionLive.mockResolvedValue(false);
      const resolveSession = pendingSessionLookup();
      const client = makeConnectingClient();

      const connecting = gateway.handleConnection(client);
      const ack = gateway.handleJoinOrg(client, { orgId: ORG_ID });
      resolveSession(SESSION);
      await connecting;

      await expect(ack).resolves.toEqual({ success: false, error: 'Sesión expirada' });
      expect(sessionValidity.isSessionLive).toHaveBeenCalledWith(SESSION_ID);
      expect(client.emit).toHaveBeenCalledWith('session:expired');
      expect(client.disconnect).toHaveBeenCalledWith(true);
      expect(client.join).not.toHaveBeenCalledWith(`org:${ORG_ID}`);
    });

    it('usuario sin membresia en esa org → no entra a la sala de la org', async () => {
      prisma.organizationMember.findFirst.mockResolvedValue(null as never);
      const resolveSession = pendingSessionLookup();
      const client = makeConnectingClient();

      const connecting = gateway.handleConnection(client);
      const ack = gateway.handleJoinOrg(client, { orgId: ORG_ID });
      resolveSession(SESSION);
      await connecting;

      await expect(ack).resolves.toEqual({
        success: false,
        error: 'No sos miembro de esta organizacion',
      });
      expect(client.join).not.toHaveBeenCalledWith(`org:${ORG_ID}`);
      expect(client.disconnect).not.toHaveBeenCalled();
    });

    it('handshake mal formado (token no string) → INVALID_SESSION + desconecta, sin rechazar la promesa ni entrar a la sala', async () => {
      // Una promesa rechazada en handleConnection la descarta Nest → unhandledRejection
      // → main.ts hace process.exit(1). Tiene que resolver siempre.
      const client = makeConnectingClient({ token: 123 });

      const connecting = gateway.handleConnection(client);
      const ack = gateway.handleJoinOrg(client, { orgId: ORG_ID });

      await expect(connecting).resolves.toBeUndefined();
      await expect(ack).resolves.toEqual({ success: false, error: 'Sesión expirada' });
      expect(client.emit).toHaveBeenCalledWith('auth:error', { code: 'INVALID_SESSION' });
      expect(client.disconnect).toHaveBeenCalledWith(true);
      expect(client.join).not.toHaveBeenCalled();
      expect(prisma.session.findFirst).not.toHaveBeenCalled();
      expect(prisma.organizationMember.findFirst).not.toHaveBeenCalled();
    });

    it('error inesperado al autenticar → SERVER_ERROR + desconecta, sin rechazar la promesa', async () => {
      const client = makeConnectingClient();
      // Fuerza un throw fuera del try de authenticate (handshake ausente).
      (client as unknown as { handshake: undefined }).handshake = undefined;

      const connecting = gateway.handleConnection(client);
      const ack = gateway.handleJoinOrg(client, { orgId: ORG_ID });

      await expect(connecting).resolves.toBeUndefined();
      await expect(ack).resolves.toEqual({ success: false, error: 'Sesión expirada' });
      expect(client.emit).toHaveBeenCalledWith('auth:error', { code: 'SERVER_ERROR' });
      expect(client.disconnect).toHaveBeenCalledWith(true);
      expect(client.join).not.toHaveBeenCalled();
    });
  });

  describe('comportamiento previo (autenticacion ya terminada)', () => {
    it('join-org despues de autenticar → entra a la sala de la org', async () => {
      prisma.session.findFirst.mockResolvedValue(SESSION as never);
      const client = makeConnectingClient();

      await gateway.handleConnection(client);
      const ack = await gateway.handleJoinOrg(client, { orgId: ORG_ID });

      expect(ack).toEqual({ success: true });
      expect(client.join).toHaveBeenCalledWith(`user:${USER_ID}`);
      expect(client.join).toHaveBeenCalledWith(`org:${ORG_ID}`);
      expect(client.data).toEqual({ sessionId: SESSION_ID, userId: USER_ID });
    });

    it('sin token → auth:error NO_TOKEN + desconecta; join-org responde "Sesión expirada"', async () => {
      const client = makeConnectingClient({});

      await gateway.handleConnection(client);
      const ack = await gateway.handleJoinOrg(client, { orgId: ORG_ID });

      expect(client.emit).toHaveBeenCalledWith('auth:error', { code: 'NO_TOKEN' });
      expect(client.disconnect).toHaveBeenCalledWith(true);
      expect(ack).toEqual({ success: false, error: 'Sesión expirada' });
      expect(prisma.session.findFirst).not.toHaveBeenCalled();
      expect(client.join).not.toHaveBeenCalled();
    });
  });
});
