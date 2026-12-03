import * as bcrypt from 'bcryptjs';
import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { OrgMembershipService } from '../org-membership.service';
import { OrganizationService } from '../organization.service';
import { InviteService } from '../invite.service';
import { PrismaService } from '../../../database/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { EmailInvitationService } from '../../../infrastructure/email/email-invitation.service';
import { OnboardingService } from '../../auth/onboarding/onboarding.service';
import { AuthService } from '../../auth/auth.service';
import { AppException } from '../../../common/filters/app-exception';

/**
 * #82 — hotfix de seguridad: invitar el email de una cuenta existente NO cambia su contraseña.
 *
 * Antes, `createMember` le pisaba el hash con la clave que mandaba el que invita (`dto.password`)
 * o con una temporal que le devolvia en la respuesta: cualquier Owner de su org personal (registro
 * publico) podia tomar la cuenta de cualquier usuario conociendo su email.
 *
 * Usuarios y cuentas viven en un store en memoria; el login es el `AuthService.login` real, con
 * bcrypt real. Asi se prueba lo que importa: que clave sirve para entrar despues de la invitacion.
 */

const ORG = 'org-atacante';
const ROLE = { id: 'role-dev', name: 'Developer' };
const INVITER = 'user-atacante';
const VICTIM_EMAIL = 'victima@zentikk.test';
const VICTIM_PASSWORD = 'clave-de-siempre';
const CHOSEN_PASSWORD = 'clave-del-atacante';

const ACCOUNT_WRITES = [
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'upsert',
  'delete',
  'deleteMany',
] as const;
const USER_WRITES = ['update', 'updateMany', 'upsert'] as const;
const RAW_SQL = ['$executeRaw', '$executeRawUnsafe', '$queryRaw', '$queryRawUnsafe'] as const;

/** Los metodos de Prisma que podrian pisar la clave o `mustChangePassword` y que se llamaron. */
function credentialWrites(prisma: DeepMockProxy<PrismaService>): string[] {
  const calls: [string, number][] = [
    ...ACCOUNT_WRITES.map((m): [string, number] => [`account.${m}`, prisma.account[m].mock.calls.length]),
    ...USER_WRITES.map((m): [string, number] => [`user.${m}`, prisma.user[m].mock.calls.length]),
    ...RAW_SQL.map((m): [string, number] => [m, prisma[m].mock.calls.length]),
  ];
  return calls.filter(([, n]) => n > 0).map(([name]) => name);
}

interface StoredUser {
  id: string;
  email: string;
  name: string;
  image: string | null;
  emailVerified: boolean;
  mustChangePassword: boolean;
}

interface FindUserArgs {
  where: { id?: string; email?: string };
  include?: { accounts?: unknown };
}

/** Store en memoria de usuarios, hashes y membresias, cableado a un PrismaService mockeado. */
function buildStore(prisma: DeepMockProxy<PrismaService>) {
  const users = new Map<string, StoredUser>();
  const hashes = new Map<string, string>();
  const members: { id: string; organizationId: string; userId: string; roleId: string }[] = [];
  let seq = 0;

  const byArgs = (where: FindUserArgs['where']) =>
    [...users.values()].find((u) => (where.id ? u.id === where.id : u.email === where.email));

  prisma.user.findUnique.mockImplementation(((args: FindUserArgs) => {
    const u = byArgs(args.where);
    if (!u) return Promise.resolve(null);
    const row = args.include?.accounts ? { ...u, accounts: [{ password: hashes.get(u.id) ?? null }] } : { ...u };
    return Promise.resolve(row);
  }) as never);

  prisma.user.create.mockImplementation(((args: { data: Partial<StoredUser> & { email: string; name: string } }) => {
    const u: StoredUser = {
      id: `user-${++seq}`,
      image: null,
      emailVerified: false,
      mustChangePassword: false,
      ...args.data,
    };
    users.set(u.id, u);
    return Promise.resolve({ ...u });
  }) as never);

  prisma.user.update.mockImplementation(((args: { where: { id: string }; data: Partial<StoredUser> }) => {
    const u = users.get(args.where.id)!;
    Object.assign(u, args.data);
    return Promise.resolve({ ...u });
  }) as never);

  prisma.account.create.mockImplementation(((args: { data: { userId: string; password: string } }) => {
    hashes.set(args.data.userId, args.data.password);
    return Promise.resolve({ id: `acc-${args.data.userId}`, ...args.data });
  }) as never);

  prisma.account.updateMany.mockImplementation(((args: {
    where: { userId: string };
    data: { password?: string };
  }) => {
    if (args.data.password !== undefined) hashes.set(args.where.userId, args.data.password);
    return Promise.resolve({ count: 1 });
  }) as never);

  prisma.organizationMember.findUnique.mockImplementation(((args: {
    where: { organizationId_userId: { organizationId: string; userId: string } };
  }) => {
    const k = args.where.organizationId_userId;
    return Promise.resolve(members.find((m) => m.organizationId === k.organizationId && m.userId === k.userId) ?? null);
  }) as never);

  prisma.organizationMember.create.mockImplementation(((args: {
    data: { organizationId: string; userId: string; roleId: string };
  }) => {
    const m = { id: `member-${++seq}`, ...args.data };
    members.push(m);
    const u = users.get(m.userId)!;
    return Promise.resolve({ ...m, user: { id: u.id, name: u.name, email: u.email }, role: { ...ROLE } });
  }) as never);

  // Array: las operaciones ya corrieron al armar el array. Callback: corre contra el mismo mock.
  prisma.$transaction.mockImplementation(((arg: unknown) =>
    typeof arg === 'function'
      ? (arg as (tx: PrismaService) => Promise<unknown>)(prisma)
      : Promise.all(arg as Promise<unknown>[])) as never);

  prisma.session.create.mockImplementation(((args: { data: { token: string; expiresAt: Date } }) =>
    Promise.resolve({ id: `session-${++seq}`, ...args.data })) as never);

  prisma.role.findFirst.mockResolvedValue({ ...ROLE, organizationId: ORG } as never);
  prisma.organization.findUnique.mockResolvedValue({ name: 'Org del Atacante' } as never);

  return {
    async addUser(email: string, password: string, extra: Partial<StoredUser> = {}) {
      const u: StoredUser = {
        id: `user-${++seq}`,
        email,
        name: email.split('@')[0],
        image: null,
        emailVerified: true,
        mustChangePassword: false,
        ...extra,
      };
      users.set(u.id, u);
      hashes.set(u.id, await bcrypt.hash(password, 4));
      return u;
    },
    addMember: (organizationId: string, userId: string, roleId: string) =>
      members.push({ id: `member-${++seq}`, organizationId, userId, roleId }),
    userByEmail: (email: string) => [...users.values()].find((u) => u.email === email),
    hashOf: (userId: string) => hashes.get(userId),
    membersOf: (userId: string) => members.filter((m) => m.userId === userId),
  };
}

describe('OrgMembershipService.createMember — cuenta existente (#82)', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let onboarding: DeepMockProxy<OnboardingService>;
  let sendTeamInviteEmail: jest.Mock;
  let sendExistingAccountInviteEmail: jest.Mock;
  let emailEnabled: boolean;
  let service: OrgMembershipService;
  let auth: AuthService;
  let store: ReturnType<typeof buildStore>;

  beforeEach(async () => {
    prisma = mockDeep<PrismaService>();
    onboarding = mockDeep<OnboardingService>();
    sendTeamInviteEmail = jest.fn().mockResolvedValue(undefined);
    sendExistingAccountInviteEmail = jest.fn().mockResolvedValue(undefined);
    emailEnabled = true;
    // Cast puntual: solo se usan `isEnabled` y los dos mails de invitacion de este servicio.
    const email = {
      get isEnabled() {
        return emailEnabled;
      },
      sendTeamInviteEmail,
      sendExistingAccountInviteEmail,
    } as unknown as EmailInvitationService;

    const orgService = mockDeep<OrganizationService>();
    orgService.findById.mockResolvedValue({ id: ORG } as never);

    service = new OrgMembershipService(
      prisma,
      mockDeep<EventEmitter2>(),
      orgService,
      email,
      onboarding,
      mockDeep<AuditService>(),
    );
    auth = new AuthService(prisma, mockDeep<EventEmitter2>(), orgService, email);
    store = buildStore(prisma);

    await store.addUser('atacante@zentikk.test', 'clave-atacante', { id: INVITER });
  });

  const login = (email: string, password: string) =>
    auth.login({ email, password }).then(
      (r) => `OK ${r.user.email}`,
      (e: AppException) => `ERROR ${e.statusCode}`,
    );

  const CASES = [
    {
      caso: 'el que invita elige la clave (dto.password)',
      dto: { password: CHOSEN_PASSWORD },
      activation: 'email-sent' as const,
    },
    { caso: 'sin clave y con el correo andando', dto: {}, activation: 'email-sent' as const },
    { caso: 'sin clave y con el correo caido', dto: {}, activation: 'temp-password' as const },
  ];

  describe.each(CASES)('S1: $caso', ({ dto, activation }) => {
    let victimId: string;
    let hashBefore: string;

    beforeEach(async () => {
      onboarding.createActivation.mockResolvedValue({ mode: activation, tempPassword: 'Tmp12345' });
      emailEnabled = activation === 'email-sent';
      const victim = await store.addUser(VICTIM_EMAIL, VICTIM_PASSWORD);
      victimId = victim.id;
      hashBefore = store.hashOf(victimId)!;
    });

    const invite = () =>
      service.createMember(ORG, { name: 'Cualquiera', email: 'Victima@Zentikk.test', roleId: ROLE.id, ...dto }, INVITER);

    it('S1: el hash de la contrasena y mustChangePassword no cambian', async () => {
      await invite();

      expect(store.hashOf(victimId)).toBe(hashBefore);
      expect(store.userByEmail(VICTIM_EMAIL)!.mustChangePassword).toBe(false);
      // El store solo simula algunos metodos. Cualquier otra escritura (account.update, upsert, SQL crudo...)
      // pisaria la clave en la DB real sin que el hash del store cambie: se exige que no haya ninguna.
      expect(credentialWrites(prisma)).toEqual([]);
    });

    it('S1: la respuesta no trae temporaryPassword y crea solo la membresia con el rol pedido', async () => {
      const res = await invite();

      expect(res.temporaryPassword).toBeUndefined();
      expect(JSON.stringify(res)).not.toContain('Tmp12345');
      expect(res.isNewUser).toBe(false);
      expect(store.membersOf(victimId)).toEqual([
        expect.objectContaining({ organizationId: ORG, userId: victimId, roleId: ROLE.id }),
      ]);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('S1: la clave elegida o devuelta no sirve para entrar y la de siempre si (login real)', async () => {
      const res = await invite();

      expect(await login(VICTIM_EMAIL, VICTIM_PASSWORD)).toBe(`OK ${VICTIM_EMAIL}`);
      expect(await login(VICTIM_EMAIL, CHOSEN_PASSWORD)).toBe('ERROR 401');
      if (res.temporaryPassword) {
        expect(await login(VICTIM_EMAIL, res.temporaryPassword)).toBe('ERROR 401');
      }
    });

    it('S1/S2: no genera activacion ni manda una contrasena por mail a la cuenta existente', async () => {
      await invite();

      expect(onboarding.createActivation).not.toHaveBeenCalled();
      expect(sendTeamInviteEmail).not.toHaveBeenCalled();
    });

    it('S2: le avisa "te sumaron a <org>" para que entre con su cuenta de siempre, sin ninguna clave', async () => {
      await invite();

      // `toHaveBeenCalledWith` con el objeto exacto: si el aviso llevara una clave, no matchea.
      expect(sendExistingAccountInviteEmail).toHaveBeenCalledTimes(1);
      expect(sendExistingAccountInviteEmail).toHaveBeenCalledWith({
        email: VICTIM_EMAIL,
        invitedByName: 'atacante',
        organizationName: 'Org del Atacante',
        roleName: ROLE.name,
      });
      expect(JSON.stringify(sendExistingAccountInviteEmail.mock.calls)).not.toMatch(
        new RegExp(`${CHOSEN_PASSWORD}|Tmp12345|password`, 'i'),
      );
    });
  });

  it('ya es miembro de esta org → 409 ALREADY_MEMBER y la contrasena queda igual (comportamiento previo)', async () => {
    const victim = await store.addUser(VICTIM_EMAIL, VICTIM_PASSWORD);
    store.addMember(ORG, victim.id, ROLE.id);
    const hashBefore = store.hashOf(victim.id);

    const err = await service
      .createMember(ORG, { name: 'x', email: VICTIM_EMAIL, roleId: ROLE.id, password: CHOSEN_PASSWORD }, INVITER)
      .catch((e: AppException) => e);

    expect(err).toBeInstanceOf(AppException);
    expect((err as AppException).statusCode).toBe(409);
    expect((err as AppException).code).toBe('ALREADY_MEMBER');
    expect(store.hashOf(victim.id)).toBe(hashBefore);
    expect(await login(VICTIM_EMAIL, VICTIM_PASSWORD)).toBe(`OK ${VICTIM_EMAIL}`);
    expect(sendExistingAccountInviteEmail).not.toHaveBeenCalled();
  });
});

describe('OrgMembershipService.createMember — usuario nuevo sigue igual (#82, no regresion)', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let onboarding: DeepMockProxy<OnboardingService>;
  let sendTeamInviteEmail: jest.Mock;
  let sendExistingAccountInviteEmail: jest.Mock;
  let emailEnabled: boolean;
  let service: OrgMembershipService;
  let auth: AuthService;
  let store: ReturnType<typeof buildStore>;
  const NEW_EMAIL = 'nuevo@zentikk.test';

  beforeEach(async () => {
    prisma = mockDeep<PrismaService>();
    onboarding = mockDeep<OnboardingService>();
    sendTeamInviteEmail = jest.fn().mockResolvedValue(undefined);
    sendExistingAccountInviteEmail = jest.fn().mockResolvedValue(undefined);
    emailEnabled = true;
    // Cast puntual: solo se usan `isEnabled` y los dos mails de invitacion de este servicio.
    const email = {
      get isEnabled() {
        return emailEnabled;
      },
      sendTeamInviteEmail,
      sendExistingAccountInviteEmail,
    } as unknown as EmailInvitationService;
    const orgService = mockDeep<OrganizationService>();
    orgService.findById.mockResolvedValue({ id: ORG } as never);
    service = new OrgMembershipService(
      prisma,
      mockDeep<EventEmitter2>(),
      orgService,
      email,
      onboarding,
      mockDeep<AuditService>(),
    );
    auth = new AuthService(prisma, mockDeep<EventEmitter2>(), orgService, email);
    store = buildStore(prisma);
    await store.addUser('atacante@zentikk.test', 'clave-atacante', { id: INVITER });
  });

  const canLogin = (password: string) =>
    auth.login({ email: NEW_EMAIL, password }).then(
      () => true,
      () => false,
    );

  it('sin clave y con el correo andando: activacion por mail, sin temporaryPassword', async () => {
    onboarding.createActivation.mockResolvedValue({ mode: 'email-sent' });

    const res = await service.createMember(ORG, { name: 'Nuevo', email: NEW_EMAIL, roleId: ROLE.id }, INVITER);

    const user = store.userByEmail(NEW_EMAIL)!;
    expect(res).toEqual(
      expect.objectContaining({ isNewUser: true, activationMode: 'email-sent', temporaryPassword: undefined }),
    );
    expect(user).toEqual(expect.objectContaining({ mustChangePassword: true, emailVerified: false }));
    expect(store.hashOf(user.id)).toEqual(expect.any(String));
    expect(store.membersOf(user.id)).toEqual([expect.objectContaining({ organizationId: ORG, roleId: ROLE.id })]);
    expect(onboarding.createActivation).toHaveBeenCalledWith(
      expect.objectContaining({ userId: user.id, userEmail: NEW_EMAIL, organizationName: 'Org del Atacante' }),
    );
    expect(sendTeamInviteEmail).not.toHaveBeenCalled();
    expect(sendExistingAccountInviteEmail).not.toHaveBeenCalled();
  });

  it('sin clave y con el correo caido: devuelve la clave temporal, entra con ella y la manda por mail', async () => {
    emailEnabled = false;
    onboarding.createActivation.mockResolvedValue({ mode: 'temp-password', tempPassword: 'ignorada' });

    const res = await service.createMember(ORG, { name: 'Nuevo', email: NEW_EMAIL, roleId: ROLE.id }, INVITER);

    expect(res).toEqual(expect.objectContaining({ isNewUser: true, activationMode: 'temp-password' }));
    expect(res.temporaryPassword).toEqual(expect.any(String));
    expect(await canLogin(res.temporaryPassword!)).toBe(true);
    expect(store.userByEmail(NEW_EMAIL)).toEqual(
      expect.objectContaining({ mustChangePassword: true, emailVerified: true }),
    );
    expect(sendTeamInviteEmail).toHaveBeenCalledWith(
      expect.objectContaining({ email: NEW_EMAIL, temporaryPassword: res.temporaryPassword, roleName: ROLE.name }),
    );
    expect(sendExistingAccountInviteEmail).not.toHaveBeenCalled();
  });

  it('con dto.password: entra con esa clave, no hay activacion y la respuesta no la repite', async () => {
    const res = await service.createMember(
      ORG,
      { name: 'Nuevo', email: NEW_EMAIL, roleId: ROLE.id, password: 'clave-elegida-1' },
      INVITER,
    );

    expect(res).toEqual(
      expect.objectContaining({ isNewUser: true, activationMode: 'temp-password', temporaryPassword: undefined }),
    );
    expect(await canLogin('clave-elegida-1')).toBe(true);
    expect(onboarding.createActivation).not.toHaveBeenCalled();
    expect(sendTeamInviteEmail).toHaveBeenCalledWith(expect.objectContaining({ temporaryPassword: 'clave-elegida-1' }));
    expect(sendExistingAccountInviteEmail).not.toHaveBeenCalled();
  });
});

describe('InviteService.joinByCode — unirse con link no toca credenciales (#82 S3)', () => {
  it('crea la membresia y no escribe cuentas ni usuarios', async () => {
    const prisma = mockDeep<PrismaService>();
    prisma.inviteLink.findUnique.mockResolvedValue({
      id: 'inv-1',
      organizationId: ORG,
      roleId: ROLE.id,
      isActive: true,
      expiresAt: null,
      maxUses: null,
      usedCount: 0,
    } as never);
    prisma.organizationMember.findUnique.mockResolvedValue(null as never);
    prisma.$transaction.mockImplementation(((fn: (tx: PrismaService) => Promise<unknown>) => fn(prisma)) as never);
    prisma.organizationMember.create.mockResolvedValue({ id: 'm-1', role: ROLE, user: { name: 'x', email: 'x' } } as never);

    await new InviteService(prisma, mockDeep<EventEmitter2>()).joinByCode('code-1', 'user-1');

    expect(prisma.organizationMember.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { organizationId: ORG, userId: 'user-1', roleId: ROLE.id } }),
    );
    expect(prisma.account.updateMany).not.toHaveBeenCalled();
    expect(prisma.account.update).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.create).not.toHaveBeenCalled();
  });
});
