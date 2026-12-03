import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { Socket } from 'socket.io';
import { ChatGateway } from './chat.gateway';
import { MessageService } from './chat.service';
import { PrismaService } from '../../database/prisma.service';
import { SessionValidityService } from '../auth/session-validity.service';

/**
 * B3 (#80 T2c): `channel:join` y `message:send` que llegan mientras
 * `handleConnection` todavia autentica. Nest llama a handleConnection sin
 * esperarla y el cliente recibe `connect` en el acto (use-socket.ts re-joinea la
 * sala en `connect`), asi que el handler tiene que esperar la autenticacion en curso.
 *
 * Prisma + MessageService + SessionValidityService MOCKEADOS — NUNCA tocan
 * DATABASE_URL (prod).
 */
describe('ChatGateway — handlers y autenticacion en curso (B3 #80)', () => {
  const CHANNEL_ID = 'channel-1';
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
  let messageService: DeepMockProxy<MessageService>;
  let sessionValidity: DeepMockProxy<SessionValidityService>;
  let gateway: ChatGateway;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    messageService = mockDeep<MessageService>();
    sessionValidity = mockDeep<SessionValidityService>();
    gateway = new ChatGateway(messageService, prisma, sessionValidity);

    sessionValidity.isSessionLive.mockResolvedValue(true);
    prisma.channelMember.findFirst.mockResolvedValue({ id: 'cm-1' } as never);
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

  it('channel:join antes de que termine la autenticacion → entra a la sala del canal', async () => {
    const resolveSession = pendingSessionLookup();
    const client = makeConnectingClient();

    const connecting = gateway.handleConnection(client);
    const ack = gateway.handleJoinChannel(client, { channelId: CHANNEL_ID });
    resolveSession(SESSION);
    await connecting;

    await expect(ack).resolves.toEqual({ success: true });
    expect(client.join).toHaveBeenCalledWith(CHANNEL_ID);
    expect(prisma.channelMember.findFirst).toHaveBeenCalledWith({
      where: { channelId: CHANNEL_ID, userId: USER_ID },
      select: { id: true },
    });
  });

  it('message:send antes de que termine la autenticacion → crea el mensaje con el usuario del socket', async () => {
    messageService.create.mockResolvedValue({ id: 'msg-1' } as never);
    const resolveSession = pendingSessionLookup();
    const client = makeConnectingClient();

    const connecting = gateway.handleConnection(client);
    const ack = gateway.handleMessage(client, { channelId: CHANNEL_ID, content: 'hola' });
    resolveSession(SESSION);
    await connecting;

    await expect(ack).resolves.toEqual({ success: true, data: { id: 'msg-1' } });
    expect(messageService.create).toHaveBeenCalledWith(CHANNEL_ID, USER_ID, { content: 'hola' });
  });

  it('sesion invalida o vencida durante channel:join → rechaza, desconecta y no entra a la sala', async () => {
    const resolveSession = pendingSessionLookup();
    const client = makeConnectingClient();

    const connecting = gateway.handleConnection(client);
    const ack = gateway.handleJoinChannel(client, { channelId: CHANNEL_ID });
    resolveSession(null);
    await connecting;

    await expect(ack).resolves.toEqual({ success: false, error: 'Sesión expirada' });
    expect(client.emit).toHaveBeenCalledWith('auth:error', { code: 'INVALID_SESSION' });
    expect(client.disconnect).toHaveBeenCalledWith(true);
    expect(client.join).not.toHaveBeenCalled();
    expect(prisma.channelMember.findFirst).not.toHaveBeenCalled();
  });

  it('usuario sin membresia en el canal durante channel:join → no entra a la sala', async () => {
    prisma.channelMember.findFirst.mockResolvedValue(null as never);
    const resolveSession = pendingSessionLookup();
    const client = makeConnectingClient();

    const connecting = gateway.handleConnection(client);
    const ack = gateway.handleJoinChannel(client, { channelId: CHANNEL_ID });
    resolveSession(SESSION);
    await connecting;

    await expect(ack).resolves.toEqual({ success: false, error: 'No sos miembro de este canal' });
    expect(client.join).not.toHaveBeenCalledWith(CHANNEL_ID);
  });

  it('handshake mal formado (token no string) → INVALID_SESSION + desconecta, sin rechazar la promesa ni entrar a la sala', async () => {
    // Una promesa rechazada en handleConnection la descarta Nest → unhandledRejection
    // → main.ts hace process.exit(1). Tiene que resolver siempre.
    const client = makeConnectingClient({ token: 123 });

    const connecting = gateway.handleConnection(client);
    const ack = gateway.handleJoinChannel(client, { channelId: CHANNEL_ID });

    await expect(connecting).resolves.toBeUndefined();
    await expect(ack).resolves.toEqual({ success: false, error: 'Sesión expirada' });
    expect(client.emit).toHaveBeenCalledWith('auth:error', { code: 'INVALID_SESSION' });
    expect(client.disconnect).toHaveBeenCalledWith(true);
    expect(client.join).not.toHaveBeenCalled();
    expect(prisma.session.findFirst).not.toHaveBeenCalled();
  });

  it('error inesperado al autenticar → SERVER_ERROR + desconecta, sin rechazar la promesa', async () => {
    const client = makeConnectingClient();
    // Fuerza un throw fuera del try de authenticate (handshake ausente).
    (client as unknown as { handshake: undefined }).handshake = undefined;

    const connecting = gateway.handleConnection(client);
    const ack = gateway.handleJoinChannel(client, { channelId: CHANNEL_ID });

    await expect(connecting).resolves.toBeUndefined();
    await expect(ack).resolves.toEqual({ success: false, error: 'Sesión expirada' });
    expect(client.emit).toHaveBeenCalledWith('auth:error', { code: 'SERVER_ERROR' });
    expect(client.disconnect).toHaveBeenCalledWith(true);
    expect(client.join).not.toHaveBeenCalled();
  });
});
