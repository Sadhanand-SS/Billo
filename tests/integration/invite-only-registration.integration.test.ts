import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, describe, expect, it } from 'vitest';
import type { AuthProviderPort, RegistrationGatePort } from '@/application/ports/auth';
import { createRegisterUserUseCase } from '@/application/use-cases/auth/register-user';
import { createSignInUserUseCase } from '@/application/use-cases/auth/sign-in-user';
import {
  getSignUpPageGate,
  handleAuthGet,
  handleAuthPost,
  isConfiguredOwner,
} from '@/composition/auth';
import { inviteReservationPrefix } from '@/infrastructure/auth/registration-gate';
import { createIssuePasswordResetLinkUseCase } from '@/application/use-cases/auth/issue-password-reset-link';
import { createBetterAuth } from '@/infrastructure/auth/better-auth';
import {
  BetterAuthAdapter,
  PrismaPasswordResetRepository,
} from '@/infrastructure/auth/better-auth-adapter';
import { PostgresRateLimiter } from '@/infrastructure/auth/rate-limiter';
import { PostgresRegistrationGate } from '@/infrastructure/auth/registration-gate';
import { NodeTokenCrypto } from '@/infrastructure/crypto/node-crypto';
import { prisma } from '@/infrastructure/db/prisma';
import { SystemClock, UuidGenerator } from '@/infrastructure/logging/json-logger';
import {
  disconnectPrismaAfterTests,
  seedGroupWithMembers,
  seedUser,
  testRepos,
  uuid,
} from './helpers';
import { resolveIntegrationTestDatabaseUrl } from './test-db-guard';

const NOW = new Date('2026-12-16T10:00:00Z');
const silentLogger = { info() {}, error() {} };

function wrapAuthProvider(
  base: AuthProviderPort,
  overrides: Partial<AuthProviderPort>,
): AuthProviderPort {
  return {
    signUpWithEmail: (i) => base.signUpWithEmail(i),
    signInWithEmail: (i) => base.signInWithEmail(i),
    signOutCurrent: (h) => base.signOutCurrent(h),
    revokeAllSessions: (h) => base.revokeAllSessions(h),
    getSession: (h) => base.getSession(h),
    ...overrides,
  };
}

function buildUseCasesForClient(
  db: PrismaClient,
  options?: { bootstrapLockTimeoutMs?: number; bootstrapLockWaitMs?: number },
) {
  const tokenCrypto = new NodeTokenCrypto();
  const rateLimiter = new PostgresRateLimiter(db);
  const registrationGate = new PostgresRegistrationGate(db, options);
  const betterAuth = createBetterAuth(db);
  const authProvider = new BetterAuthAdapter(betterAuth);
  const clock = new SystemClock();
  const ids = new UuidGenerator();

  return {
    betterAuth,
    authProvider,
    rateLimiter,
    registrationGate,
    registerUser: createRegisterUserUseCase({
      authProvider,
      rateLimiter,
      registrationGate,
      tokenCrypto,
      clock,
      ids,
      logger: silentLogger,
    }),
    signInUser: createSignInUserUseCase({
      authProvider,
      rateLimiter,
      clock,
      ids,
      logger: silentLogger,
    }),
  };
}

describe('DR-010 Invite-only registration, RC-14 auth endpoint closure, and concurrent bootstrap', () => {
  afterAll(async () => {
    await disconnectPrismaAfterTests();
  });

  it('enforces invite-only rules against real PostgreSQL and keeps pending invitees blocked until accept', async () => {
    const { groupId, owner } = await seedGroupWithMembers(['Owner']);
    const { registerUser, signInUser } = buildUseCasesForClient(prisma);
    const tokenCrypto = new NodeTokenCrypto();
    let ipCounter = 10;
    const nextIp = () => `203.0.113.${++ipCounter}`;

    // Open 1-use invite token
    const validRaw = tokenCrypto.generateOpaqueToken();
    const validHash = tokenCrypto.sha256Hex(validRaw);
    await testRepos.invitations.createInvitation({
      groupId,
      actorUserId: owner.id,
      tokenHash: validHash,
      expiresAt: new Date(Date.now() + 86_400_000),
      maxUses: 1,
      inviteeEmail: null,
      requestId: uuid(),
      now: new Date(),
    });

    // Expired token (created 2m ago, expired 1m ago so expiresAt > createdAt CHECK passes)
    const expiredRaw = tokenCrypto.generateOpaqueToken();
    await prisma.invitation.create({
      data: {
        groupId,
        tokenHash: tokenCrypto.sha256Hex(expiredRaw),
        createdBy: owner.id,
        createdAt: new Date(Date.now() - 120_000),
        expiresAt: new Date(Date.now() - 60_000),
        maxUses: 5,
      },
    });

    // Revoked token
    const revokedRaw = tokenCrypto.generateOpaqueToken();
    await prisma.invitation.create({
      data: {
        groupId,
        tokenHash: tokenCrypto.sha256Hex(revokedRaw),
        createdBy: owner.id,
        expiresAt: new Date(Date.now() + 86_400_000),
        maxUses: 5,
        revokedAt: new Date(),
        revokedBy: owner.id,
      },
    });

    // Reused / exhausted token
    const exhaustedRaw = tokenCrypto.generateOpaqueToken();
    await prisma.invitation.create({
      data: {
        groupId,
        tokenHash: tokenCrypto.sha256Hex(exhaustedRaw),
        createdBy: owner.id,
        expiresAt: new Date(Date.now() + 86_400_000),
        maxUses: 1,
        useCount: 1,
      },
    });

    // 1. Missing invitation rejected (userCount > 0)
    const missingRes = await registerUser({
      name: 'No Invite',
      email: `noinvite-${uuid()}@billo.test`,
      password: 'valid-password-123',
      clientIp: nextIp(),
      headers: new Headers(),
    });
    expect(missingRes).toMatchObject({ ok: false, code: 'FORBIDDEN' });

    // 2. Expired / revoked / exhausted / invalid tokens rejected
    for (const badToken of [expiredRaw, revokedRaw, exhaustedRaw, 'not-a-real-token-1234567890']) {
      const badRes = await registerUser({
        name: 'Bad Invite',
        email: `bad-${uuid()}@billo.test`,
        password: 'valid-password-123',
        inviteToken: badToken,
        clientIp: nextIp(),
        headers: new Headers(),
      });
      expect(badRes).toMatchObject({ ok: false, code: 'FORBIDDEN' });
    }

    // 3. Valid open invitation allows registration, preserves existing invite useCount=0, and denies group access until accepted
    const friendEmail = `invited-${uuid()}@billo.test`;
    const friendIp = nextIp();
    const okRes = await registerUser({
      name: 'Invited Friend',
      email: friendEmail,
      password: 'valid-friend-password',
      nextPath: `/invite/${encodeURIComponent(validRaw)}`,
      clientIp: friendIp,
      headers: new Headers(),
    });
    expect(okRes.ok).toBe(true);
    if (!okRes.ok) return;

    const invAfterReg = await prisma.invitation.findUnique({ where: { tokenHash: validHash } });
    expect(invAfterReg?.useCount).toBe(0);

    // Pending invitee must NOT be able to view or participate in the group until accepting
    const pendingLedger = await testRepos.ledger.getGroupLedger(groupId, okRes.data.userId);
    expect(pendingLedger).toMatchObject({ ok: false, code: 'NOT_A_MEMBER' });

    // Existing/registered user can sign in normally without needing an invitation
    const loginRes = await signInUser({
      email: friendEmail,
      password: 'valid-friend-password',
      clientIp: friendIp,
      headers: new Headers(),
    });
    expect(loginRes.ok).toBe(true);

    // Accepting the invitation grants access and consumes the single-use token
    const acceptRes = await testRepos.invitations.acceptInvitation({
      tokenHash: validHash,
      actorUserId: okRes.data.userId,
      requestId: uuid(),
      now: new Date(),
    });
    expect(acceptRes.ok).toBe(true);
    const activeLedger = await testRepos.ledger.getGroupLedger(groupId, okRes.data.userId);
    expect(activeLedger.ok).toBe(true);

    // Now exhausted token cannot register another stranger
    const afterExhaust = await registerUser({
      name: 'Second Stranger',
      email: `after-exhaust-${uuid()}@billo.test`,
      password: 'valid-password-123',
      inviteToken: validRaw,
      clientIp: nextIp(),
      headers: new Headers(),
    });
    expect(afterExhaust).toMatchObject({ ok: false, code: 'FORBIDDEN' });

    // 4. Invitation for an archived group also cannot register new accounts
    const archivedSeed = await seedGroupWithMembers(['Archived Owner']);
    const archivedRaw = tokenCrypto.generateOpaqueToken();
    await testRepos.invitations.createInvitation({
      groupId: archivedSeed.groupId,
      actorUserId: archivedSeed.owner.id,
      tokenHash: tokenCrypto.sha256Hex(archivedRaw),
      expiresAt: new Date(Date.now() + 86_400_000),
      maxUses: 5,
      inviteeEmail: null,
      requestId: uuid(),
      now: NOW,
    });
    await testRepos.groups.archiveGroup({
      groupId: archivedSeed.groupId,
      actorUserId: archivedSeed.owner.id,
      requestId: uuid(),
      now: NOW,
    });
    const archivedGroupReg = await registerUser({
      name: 'Archived Group Target',
      email: `archived-group-${uuid()}@billo.test`,
      password: 'valid-password-123',
      inviteToken: archivedRaw,
      clientIp: nextIp(),
      headers: new Headers(),
    });
    expect(archivedGroupReg).toMatchObject({ ok: false, code: 'FORBIDDEN' });

    // Ensure seeded helper unused-user login path not disturbed
    const seededUser = await seedUser('LoginOnly');
    expect(seededUser.id).toBeTruthy();
  });

  it('RC-14: blocks direct HTTP POST bypasses on /api/auth/sign-up/email and /api/auth/sign-in/email with 404', async () => {
    const emailBefore = `bypass-${uuid()}@billo.test`;

    const signUpBypass = await handleAuthPost(
      new Request('http://localhost:3000/api/auth/sign-up/email', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: 'Attacker',
          email: emailBefore,
          password: 'attacker-password-123',
        }),
      }),
    );
    expect(signUpBypass.status).toBe(404);
    expect(await prisma.user.findUnique({ where: { email: emailBefore } })).toBeNull();

    const signInBypass = await handleAuthPost(
      new Request('http://localhost:3000/api/auth/sign-in/email', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: emailBefore, password: 'x' }),
      }),
    );
    expect(signInBypass.status).toBe(404);

    const forgetBypass = await handleAuthPost(
      new Request('http://localhost:3000/api/auth/forget-password', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: emailBefore }),
      }),
    );
    expect(forgetBypass.status).toBe(404);

    const signOutAllowed = await handleAuthPost(
      new Request('http://localhost:3000/api/auth/sign-out', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      }),
    );
    expect(signOutAllowed.status).not.toBe(404);

    // Finding 3.3: GET endpoints strictly allow-listed (/get-session, /ok)
    const getSessionOk = await handleAuthGet(
      new Request('http://localhost:3000/api/auth/get-session', { method: 'GET' }),
    );
    expect(getSessionOk.status).toBe(200);

    const okHealth = await handleAuthGet(
      new Request('http://localhost:3000/api/auth/ok', { method: 'GET' }),
    );
    expect(okHealth.status).toBe(200);

    for (const blockedGet of [
      '/api/auth/list-sessions',
      '/api/auth/verify-email',
      '/api/auth/reset-password/some-token',
    ]) {
      const blockedRes = await handleAuthGet(
        new Request(`http://localhost:3000${blockedGet}`, { method: 'GET' }),
      );
      expect(blockedRes.status).toBe(404);
    }
  });

  it('caps unaccepted invitation registrations, handles abandonment/failure, and enforces lifecycle on accept/decline against PostgreSQL', async () => {
    const { groupId, owner } = await seedGroupWithMembers(['CapOwner']);
    const tokenCrypto = new NodeTokenCrypto();
    const rateLimiter = new PostgresRateLimiter(prisma);
    const registrationGate = new PostgresRegistrationGate(prisma);
    const authProvider = new BetterAuthAdapter(createBetterAuth(prisma));
    const ids = new UuidGenerator();
    let mutableNow = new Date();
    let ipSeq = 40;
    const nextIp = () => `203.0.113.${++ipSeq}`;

    const mutableClockRegister = createRegisterUserUseCase({
      authProvider,
      rateLimiter,
      registrationGate,
      tokenCrypto,
      clock: { now: () => mutableNow },
      ids,
      logger: silentLogger,
    });

    // 1. Concurrent maxUses=1 registrations allow only 1 unaccepted account
    const oneUseRaw = tokenCrypto.generateOpaqueToken();
    const oneUseHash = tokenCrypto.sha256Hex(oneUseRaw);
    await testRepos.invitations.createInvitation({
      groupId,
      actorUserId: owner.id,
      tokenHash: oneUseHash,
      expiresAt: new Date(mutableNow.getTime() + 86_400_000),
      maxUses: 1,
      inviteeEmail: null,
      requestId: uuid(),
      now: mutableNow,
    });

    const [capA, capB] = await Promise.all([
      mutableClockRegister({
        name: 'Cap Racer A',
        email: `cap-a-${uuid()}@billo.test`,
        password: 'valid-password-123',
        inviteToken: oneUseRaw,
        clientIp: nextIp(),
        headers: new Headers(),
      }),
      mutableClockRegister({
        name: 'Cap Racer B',
        email: `cap-b-${uuid()}@billo.test`,
        password: 'valid-password-123',
        inviteToken: oneUseRaw,
        clientIp: nextIp(),
        headers: new Headers(),
      }),
    ]);
    expect([capA, capB].filter((r) => r.ok)).toHaveLength(1);
    const capFail = [capA, capB].find((r) => !r.ok);
    expect(capFail).toMatchObject({ ok: false, code: 'FORBIDDEN' });

    const invAfterCap = await prisma.invitation.findUnique({ where: { tokenHash: oneUseHash } });
    expect(invAfterCap?.useCount).toBe(0);

    // 2. Abandoned registration expires after 15 minutes so a replacement invitee can register
    mutableNow = new Date(mutableNow.getTime() + 16 * 60 * 1000);
    const afterAbandon = await mutableClockRegister({
      name: 'Replacement Friend',
      email: `replace-${uuid()}@billo.test`,
      password: 'valid-password-123',
      inviteToken: oneUseRaw,
      clientIp: nextIp(),
      headers: new Headers(),
    });
    expect(afterAbandon.ok).toBe(true);

    // 3. Concurrent registration vs existing-user acceptance on a fresh maxUses=1 invite
    const raceRaw = tokenCrypto.generateOpaqueToken();
    const raceHash = tokenCrypto.sha256Hex(raceRaw);
    await testRepos.invitations.createInvitation({
      groupId,
      actorUserId: owner.id,
      tokenHash: raceHash,
      expiresAt: new Date(mutableNow.getTime() + 86_400_000),
      maxUses: 1,
      inviteeEmail: null,
      requestId: uuid(),
      now: mutableNow,
    });
    const existingFriend = await seedUser('ExistingFriend');

    const [regRace, acceptRace] = await Promise.all([
      mutableClockRegister({
        name: 'Concurrent Registrant',
        email: `con-reg-${uuid()}@billo.test`,
        password: 'valid-password-123',
        inviteToken: raceRaw,
        clientIp: nextIp(),
        headers: new Headers(),
      }),
      testRepos.invitations.acceptInvitation({
        tokenHash: raceHash,
        actorUserId: existingFriend.id,
        requestId: uuid(),
        now: mutableNow,
      }),
    ]);
    expect(acceptRace.ok).toBe(true);
    if (regRace.ok) {
      // Registration won first; acceptance also succeeded -> registrant remains blocked on accept
      const delayedAccept = await testRepos.invitations.acceptInvitation({
        tokenHash: raceHash,
        actorUserId: regRace.data.userId,
        requestId: uuid(),
        now: mutableNow,
      });
      expect(delayedAccept).toMatchObject({ ok: false, code: 'INVITATION_EXHAUSTED' });
    } else {
      expect(regRace.code).toBe('FORBIDDEN');
    }

    // 4. Finding 2.2 & 2.3: acceptInvitation and declineInvitation lifecycle enforcement in PostgreSQL
    const anotherUser = await seedUser('LifecycleUser');
    const expRaw = tokenCrypto.generateOpaqueToken();
    await prisma.invitation.create({
      data: {
        groupId,
        tokenHash: tokenCrypto.sha256Hex(expRaw),
        createdBy: owner.id,
        createdAt: new Date(mutableNow.getTime() - 120_000),
        expiresAt: new Date(mutableNow.getTime() - 60_000),
        maxUses: 2,
      },
    });
    const revRaw = tokenCrypto.generateOpaqueToken();
    const revCreated = await testRepos.invitations.createInvitation({
      groupId,
      actorUserId: owner.id,
      tokenHash: tokenCrypto.sha256Hex(revRaw),
      expiresAt: new Date(mutableNow.getTime() + 86_400_000),
      maxUses: 2,
      inviteeEmail: null,
      requestId: uuid(),
      now: mutableNow,
    });
    expect(revCreated.ok).toBe(true);
    if (!revCreated.ok) return;

    await testRepos.invitations.revokeInvitation({
      groupId,
      invitationId: revCreated.data.id,
      actorUserId: owner.id,
      requestId: uuid(),
      now: mutableNow,
    });

    expect(
      await testRepos.invitations.acceptInvitation({
        tokenHash: tokenCrypto.sha256Hex(expRaw),
        actorUserId: anotherUser.id,
        requestId: uuid(),
        now: mutableNow,
      }),
    ).toMatchObject({ ok: false, code: 'INVITATION_INVALID' });

    expect(
      await testRepos.invitations.acceptInvitation({
        tokenHash: tokenCrypto.sha256Hex(revRaw),
        actorUserId: anotherUser.id,
        requestId: uuid(),
        now: mutableNow,
      }),
    ).toMatchObject({ ok: false, code: 'INVITATION_INVALID' });

    expect(
      await testRepos.invitations.acceptInvitation({
        tokenHash: tokenCrypto.sha256Hex('non-existent-accept-token-123456'),
        actorUserId: anotherUser.id,
        requestId: uuid(),
        now: mutableNow,
      }),
    ).toMatchObject({ ok: false, code: 'INVITATION_INVALID' });

    // Concurrent revoke vs accept leaves invitation revoked or accepted atomically
    const concRevRaw = tokenCrypto.generateOpaqueToken();
    const concRevHash = tokenCrypto.sha256Hex(concRevRaw);
    const concCreated = await testRepos.invitations.createInvitation({
      groupId,
      actorUserId: owner.id,
      tokenHash: concRevHash,
      expiresAt: new Date(mutableNow.getTime() + 86_400_000),
      maxUses: 1,
      inviteeEmail: null,
      requestId: uuid(),
      now: mutableNow,
    });
    if (!concCreated.ok) return;
    const [revRace, accRace] = await Promise.all([
      testRepos.invitations.revokeInvitation({
        groupId,
        invitationId: concCreated.data.id,
        actorUserId: owner.id,
        requestId: uuid(),
        now: mutableNow,
      }),
      testRepos.invitations.acceptInvitation({
        tokenHash: concRevHash,
        actorUserId: anotherUser.id,
        requestId: uuid(),
        now: mutableNow,
      }),
    ]);
    expect(revRace.ok || accRace.ok).toBe(true);
    if (!accRace.ok) {
      expect(accRace.code).toBe('INVITATION_INVALID');
    }

    // Archived group rejects both acceptInvitation and declineInvitation
    const archGroupSeed = await seedGroupWithMembers(['ArchOwner']);
    const archUser = await seedUser('ArchTarget');
    const archRaw = tokenCrypto.generateOpaqueToken();
    const archHash = tokenCrypto.sha256Hex(archRaw);
    await testRepos.invitations.createInvitation({
      groupId: archGroupSeed.groupId,
      actorUserId: archGroupSeed.owner.id,
      tokenHash: archHash,
      expiresAt: new Date(mutableNow.getTime() + 86_400_000),
      maxUses: 2,
      inviteeEmail: null,
      requestId: uuid(),
      now: mutableNow,
    });
    await testRepos.groups.archiveGroup({
      groupId: archGroupSeed.groupId,
      actorUserId: archGroupSeed.owner.id,
      requestId: uuid(),
      now: mutableNow,
    });
    expect(
      await testRepos.invitations.acceptInvitation({
        tokenHash: archHash,
        actorUserId: archUser.id,
        requestId: uuid(),
        now: mutableNow,
      }),
    ).toMatchObject({ ok: false, code: 'GROUP_ARCHIVED' });
    expect(
      await testRepos.invitations.declineInvitation({
        tokenHash: archHash,
        actorUserId: archUser.id,
        requestId: uuid(),
        now: mutableNow,
      }),
    ).toMatchObject({ ok: false, code: 'GROUP_ARCHIVED' });
  });

  it('allows unverified existing accounts to sign in, keeps GET /get-session and sign-out working, and tracks BILLO_OWNER_EMAIL dynamically', async () => {
    const ba = createBetterAuth(prisma);
    const authProvider = new BetterAuthAdapter(ba);
    const rateLimiter = new PostgresRateLimiter(prisma);
    const tokenCrypto = new NodeTokenCrypto();
    const ids = new UuidGenerator();
    const passwordResetRepo = new PrismaPasswordResetRepository();
    const password = 'existing-unverified-pass';
    const userEmail = `unverified-${uuid()}@billo.test`;

    const created = await authProvider.signUpWithEmail({
      name: 'Existing Unverified',
      email: userEmail,
      password,
      headers: new Headers(),
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const dbUser = await prisma.user.findUnique({ where: { id: created.user.id } });
    expect(dbUser?.emailVerified).toBe(false);

    const signInRes = await ba.api.signInEmail({
      body: { email: userEmail, password },
      asResponse: true,
    });
    expect(signInRes.status).toBe(200);
    const cookie = (signInRes.headers.get('set-cookie') ?? '').split(',')[0]?.split(';')[0] ?? '';

    const sessRes = await handleAuthGet(
      new Request('http://localhost:3000/api/auth/get-session', {
        headers: { cookie },
      }),
    );
    expect(sessRes.status).toBe(200);
    const sessJson = (await sessRes.json()) as { user?: { id: string } } | null;
    expect(sessJson?.user?.id).toBe(created.user.id);

    const signOutRes = await handleAuthPost(
      new Request('http://localhost:3000/api/auth/sign-out', {
        method: 'POST',
        headers: { cookie, origin: 'http://localhost:3000', 'content-type': 'application/json' },
        body: '{}',
      }),
    );
    expect(signOutRes.status).toBe(200);

    // Dynamic BILLO_OWNER_EMAIL consistency between UI helper (isConfiguredOwner) and use case
    const prevEnv = process.env.BILLO_OWNER_EMAIL;
    const issueReset = createIssuePasswordResetLinkUseCase({
      authProvider: wrapAuthProvider(authProvider, {
        async getSession() {
          return {
            user: created.user,
            session: { id: 'mock-sess', expiresAt: new Date(Date.now() + 60_000) },
          };
        },
      }),
      passwordResetRepo,
      rateLimiter,
      crypto: tokenCrypto,
      clock: new SystemClock(),
      ids,
      logger: silentLogger,
      ownerEmail: () => process.env.BILLO_OWNER_EMAIL,
    });
    try {
      delete process.env.BILLO_OWNER_EMAIL;
      expect(isConfiguredOwner(userEmail)).toBe(false);
      expect(
        await issueReset({ targetEmail: userEmail, clientIp: '198.51.100.70', headers: new Headers() }),
      ).toMatchObject({ ok: false, code: 'FORBIDDEN' });

      process.env.BILLO_OWNER_EMAIL = 'wrong-person@billo.test';
      expect(isConfiguredOwner(userEmail)).toBe(false);
      expect(
        await issueReset({ targetEmail: userEmail, clientIp: '198.51.100.71', headers: new Headers() }),
      ).toMatchObject({ ok: false, code: 'FORBIDDEN' });

      process.env.BILLO_OWNER_EMAIL = userEmail.toUpperCase();
      expect(isConfiguredOwner(userEmail)).toBe(true);
      const okReset = await issueReset({
        targetEmail: userEmail,
        clientIp: '198.51.100.72',
        headers: new Headers(),
      });
      expect(okReset.ok).toBe(true);
    } finally {
      if (prevEnv === undefined) {
        delete process.env.BILLO_OWNER_EMAIL;
      } else {
        process.env.BILLO_OWNER_EMAIL = prevEnv;
      }
    }
  });

  it('allows single first-account bootstrap on an empty DB and prevents concurrent double bootstrap', async () => {
    const baseUrl = resolveIntegrationTestDatabaseUrl(process.env);
    if (!baseUrl) {
      throw new Error('Expected disposable TEST_DATABASE_URL');
    }

    const withIsolatedDb = async (
      fn: (db: PrismaClient, tempUrl: string) => Promise<void>,
    ) => {
      const dbName = `billo_boot_${crypto.randomBytes(5).toString('hex')}`;
      const parsed = new URL(baseUrl);
      parsed.pathname = `/${dbName}`;
      const tempUrl = parsed.toString();

      await prisma.$executeRawUnsafe(`CREATE DATABASE "${dbName}"`);
      const tempPrisma = new PrismaClient({ datasources: { db: { url: tempUrl } } });
      try {
        execFileSync(
          process.execPath,
          [path.resolve(process.cwd(), 'node_modules/prisma/build/index.js'), 'migrate', 'deploy'],
          {
            env: { ...process.env, DATABASE_URL: tempUrl, DIRECT_URL: tempUrl },
            stdio: 'pipe',
          },
        );
        await fn(tempPrisma, tempUrl);
      } finally {
        await tempPrisma.$disconnect();
        await prisma.$executeRawUnsafe(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${dbName}' AND pid <> pg_backend_pid()`,
        );
        await prisma.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${dbName}"`);
      }
    };

    // 1. Sequential empty DB bootstrap + 2nd user refusal
    await withIsolatedDb(async (db) => {
      const { registerUser } = buildUseCasesForClient(db);
      expect(await db.user.count()).toBe(0);

      const first = await registerUser({
        name: 'Real Owner',
        email: 'owner@billo.test',
        password: 'owner-strong-password',
        clientIp: '198.51.100.1',
        headers: new Headers(),
      });
      expect(first.ok).toBe(true);
      expect(await db.user.count()).toBe(1);

      const second = await registerUser({
        name: 'Late Stranger',
        email: 'stranger@billo.test',
        password: 'stranger-password-123',
        clientIp: '198.51.100.2',
        headers: new Headers(),
      });
      expect(second).toMatchObject({ ok: false, code: 'FORBIDDEN' });
      expect(await db.user.count()).toBe(1);
    });

    // 2. Concurrent bootstrap race on an empty DB creates strictly 1 user
    await withIsolatedDb(async (db) => {
      const { registerUser } = buildUseCasesForClient(db);
      expect(await db.user.count()).toBe(0);

      const [r1, r2] = await Promise.all([
        registerUser({
          name: 'Racer One',
          email: 'racer1@billo.test',
          password: 'racer-one-password',
          clientIp: '198.51.100.10',
          headers: new Headers(),
        }),
        registerUser({
          name: 'Racer Two',
          email: 'racer2@billo.test',
          password: 'racer-two-password',
          clientIp: '198.51.100.11',
          headers: new Headers(),
        }),
      ]);

      const successes = [r1, r2].filter((r) => r.ok);
      const failures = [r1, r2].filter((r) => !r.ok);
      expect(successes).toHaveLength(1);
      expect(failures).toHaveLength(1);
      expect(failures[0]).toMatchObject({ ok: false, code: 'FORBIDDEN' });
      expect(await db.user.count()).toBe(1);
    });

    // 3. Failure & timeout rollback cleanly release pg_try_advisory_xact_lock without creating multiple users
    await withIsolatedDb(async (db) => {
      const base = buildUseCasesForClient(db, { bootstrapLockTimeoutMs: 400 });
      let signalFlakyLocked!: () => void;
      const flakyEntered = new Promise<void>((r) => {
        signalFlakyLocked = r;
      });
      const flakyAuthProvider = wrapAuthProvider(base.authProvider, {
        async signUpWithEmail(input) {
          if (input.email === 'flaky@billo.test') {
            signalFlakyLocked();
            await new Promise((r) => setTimeout(r, 120));
            throw new Error('simulated transient signup failure');
          }
          return base.authProvider.signUpWithEmail(input);
        },
      });
      const flakyRegister = createRegisterUserUseCase({
        authProvider: flakyAuthProvider,
        rateLimiter: base.rateLimiter,
        registrationGate: base.registrationGate,
        tokenCrypto: new NodeTokenCrypto(),
        clock: new SystemClock(),
        ids: new UuidGenerator(),
        logger: silentLogger,
      });

      const failedPromise = flakyRegister({
        name: 'Flaky First',
        email: 'flaky@billo.test',
        password: 'flaky-password-123',
        clientIp: '198.51.100.20',
        headers: new Headers(),
      });
      await flakyEntered;
      const recoveredPromise = flakyRegister({
        name: 'Recovered Owner',
        email: 'recovered@billo.test',
        password: 'recovered-password-123',
        clientIp: '198.51.100.21',
        headers: new Headers(),
      });

      const [failedOutcome, recoveredOutcome] = await Promise.allSettled([
        failedPromise,
        recoveredPromise,
      ]);
      expect(failedOutcome.status).toBe('rejected');
      if (failedOutcome.status === 'rejected') {
        expect(String(failedOutcome.reason)).toContain('simulated transient signup failure');
      }
      expect(recoveredOutcome.status).toBe('fulfilled');
      if (recoveredOutcome.status === 'fulfilled') {
        expect(recoveredOutcome.value).toMatchObject({ ok: true });
      }
      expect(await db.user.count()).toBe(1);

      // Timeout inside lock on already-populated DB rolls back without releasing a 2nd account
      await expect(
        base.registrationGate.withBootstrapLock(async () => {
          await new Promise((r) => setTimeout(r, 700));
          return true;
        }),
      ).rejects.toThrow();
    });

    // 4. Deliberately delayed (>30s) first bootstrap while second arrives after 30s -> strictly 1 user
    await withIsolatedDb(async (db) => {
      const base = buildUseCasesForClient(db);
      let firstCall = true;
      const slowAuthProvider = wrapAuthProvider(base.authProvider, {
        async signUpWithEmail(input) {
          if (firstCall) {
            firstCall = false;
            await new Promise((r) => setTimeout(r, 31_000));
          }
          return base.authProvider.signUpWithEmail(input);
        },
      });
      const slowRegister = createRegisterUserUseCase({
        authProvider: slowAuthProvider,
        rateLimiter: base.rateLimiter,
        registrationGate: base.registrationGate,
        tokenCrypto: new NodeTokenCrypto(),
        clock: new SystemClock(),
        ids: new UuidGenerator(),
        logger: silentLogger,
      });

      const firstPromise = slowRegister({
        name: 'Slow Real Owner',
        email: 'slow-owner@billo.test',
        password: 'slow-owner-password-123',
        clientIp: '198.51.100.30',
        headers: new Headers(),
      });

      await new Promise((r) => setTimeout(r, 30_200));
      const lateArrival = await slowRegister({
        name: 'Post-30s Attacker',
        email: 'late-attacker@billo.test',
        password: 'late-attacker-password-123',
        clientIp: '198.51.100.31',
        headers: new Headers(),
      });

      expect(await firstPromise).toMatchObject({ ok: true });
      expect(lateArrival).toMatchObject({ ok: false, code: 'FORBIDDEN' });
      expect(await db.user.count()).toBe(1);
    });

    // 5. Deliberately small connection pool (connection_limit=2) with 4 concurrent bootstrap callers -> no P2024 starvation, strictly 1 user
    await withIsolatedDb(async (_db, tempUrl) => {
      const limitedUrl = new URL(tempUrl);
      limitedUrl.searchParams.set('connection_limit', '2');
      limitedUrl.searchParams.set('pool_timeout', '3');
      const limitedDb = new PrismaClient({
        datasources: { db: { url: limitedUrl.toString() } },
      });
      try {
        const limited = buildUseCasesForClient(limitedDb);
        const results = await Promise.all(
          [1, 2, 3, 4].map((idx) =>
            limited.registerUser({
              name: `PoolRacer ${idx}`,
              email: `pool-racer-${idx}@billo.test`,
              password: 'pool-racer-password-123',
              clientIp: `198.51.100.${40 + idx}`,
              headers: new Headers(),
            }),
          ),
        );
        expect(results.filter((r) => r.ok)).toHaveLength(1);
        expect(results.filter((r) => !r.ok).every((r) => !r.ok && r.code === 'FORBIDDEN')).toBe(
          true,
        );
        expect(await limitedDb.user.count()).toBe(1);
      } finally {
        await limitedDb.$disconnect();
      }
    });

    // 6. Wait-budget exhaustion while bootstrap lock is held still refuses 2nd uninvited caller cleanly
    await withIsolatedDb(async (db) => {
      const holder = buildUseCasesForClient(db);
      const waiter = buildUseCasesForClient(db, { bootstrapLockWaitMs: 250 });

      let signalLocked!: () => void;
      let releaseLocked!: () => void;
      const lockedReady = new Promise<void>((r) => {
        signalLocked = r;
      });
      const lockPromise = holder.registrationGate.withBootstrapLock(async () => {
        signalLocked();
        await new Promise<void>((r) => {
          releaseLocked = r;
        });
        return 'done';
      });

      await lockedReady;
      const starvedWaiter = await waiter.registerUser({
        name: 'WaitBudgetExpired',
        email: 'wait-expired@billo.test',
        password: 'wait-expired-password-123',
        clientIp: '198.51.100.55',
        headers: new Headers(),
      });
      expect(starvedWaiter).toMatchObject({ ok: false, code: 'FORBIDDEN' });
      releaseLocked();
      expect(await lockPromise).toBe('done');
    });
  }, 150_000);

  it('retains invitation reservation if bindInviteSlotToUser fails after signup, and rate-limits /sign-up?next=/invite/<token>', async () => {
    const { groupId, owner } = await seedGroupWithMembers(['BindOwner']);
    const tokenCrypto = new NodeTokenCrypto();
    const rateLimiter = new PostgresRateLimiter(prisma);
    const gate = new PostgresRegistrationGate(prisma);
    const authProvider = new BetterAuthAdapter(createBetterAuth(prisma));
    const ids = new UuidGenerator();
    const now = new Date();

    // 1. Reservation binding failure retains slot & succeeds signup; acceptance on maxUses=1 reconciles & wipes reservations
    const bindRaw = tokenCrypto.generateOpaqueToken();
    const bindHash = tokenCrypto.sha256Hex(bindRaw);
    const invCreated = await testRepos.invitations.createInvitation({
      groupId,
      actorUserId: owner.id,
      tokenHash: bindHash,
      expiresAt: new Date(now.getTime() + 86_400_000),
      maxUses: 1,
      inviteeEmail: null,
      requestId: uuid(),
      now,
    });
    expect(invCreated.ok).toBe(true);
    if (!invCreated.ok) return;

    const failingBindGate: RegistrationGatePort = {
      isValidInviteTokenHash: (h, n) => gate.isValidInviteTokenHash(h, n),
      reserveInviteSlot: (h, r, n) => gate.reserveInviteSlot(h, r, n),
      releaseInviteSlot: (i, r) => gate.releaseInviteSlot(i, r),
      bindInviteSlotToUser: async () => {
        throw new Error('simulated DB error during bindInviteSlotToUser');
      },
      hasAnyUser: () => gate.hasAnyUser(),
      withBootstrapLock: (fn) => gate.withBootstrapLock(fn),
    };

    const bindFailReg = createRegisterUserUseCase({
      authProvider,
      rateLimiter,
      registrationGate: failingBindGate,
      tokenCrypto,
      clock: { now: () => now },
      ids,
      logger: silentLogger,
    });

    const firstSignup = await bindFailReg({
      name: 'Retained Friend',
      email: `retained-${uuid()}@billo.test`,
      password: 'valid-password-123',
      inviteToken: bindRaw,
      clientIp: '203.0.113.201',
      headers: new Headers(),
    });
    expect(firstSignup.ok).toBe(true);
    if (!firstSignup.ok) return;

    const reservationPrefix = inviteReservationPrefix(invCreated.data.id);
    const activeReservations = await prisma.billoRateLimit.count({
      where: { key: { startsWith: reservationPrefix } },
    });
    expect(activeReservations).toBe(1);

    // 2nd registrant is still blocked by the retained reservation
    const blockedSecond = await bindFailReg({
      name: 'Blocked Stranger',
      email: `blocked-${uuid()}@billo.test`,
      password: 'valid-password-123',
      inviteToken: bindRaw,
      clientIp: '203.0.113.202',
      headers: new Headers(),
    });
    expect(blockedSecond).toMatchObject({ ok: false, code: 'FORBIDDEN' });

    // Once user accepts, maxUses=1 exhausts and reconciles/deletes the unbound reservation
    const accepted = await testRepos.invitations.acceptInvitation({
      tokenHash: bindHash,
      actorUserId: firstSignup.data.userId,
      requestId: uuid(),
      now,
    });
    expect(accepted.ok).toBe(true);
    const leftoverAfterAccept = await prisma.billoRateLimit.count({
      where: { key: { startsWith: reservationPrefix } },
    });
    expect(leftoverAfterAccept).toBe(0);

    // 2. Rate limiting on getSignUpPageGate (/sign-up?next=/invite/<token>) shares INVITATION_LOOKUP_RATE_LIMIT (30 / 10m) without leaking validity
    const gateRaw = tokenCrypto.generateOpaqueToken();
    await testRepos.invitations.createInvitation({
      groupId,
      actorUserId: owner.id,
      tokenHash: tokenCrypto.sha256Hex(gateRaw),
      expiresAt: new Date(now.getTime() + 86_400_000),
      maxUses: 2,
      inviteeEmail: null,
      requestId: uuid(),
      now,
    });
    const probeIp = `203.0.113.250`;
    for (let i = 0; i < 30; i++) {
      const check = await getSignUpPageGate(`/invite/invalid-guess-token-${i.toString().padStart(10, '0')}`, probeIp);
      expect(check.mode).toBe('INVITE_REQUIRED');
      expect(check.rateLimited).toBeUndefined();
    }

    // 31st check even with a REAL valid invite token is throttled without leaking validity
    const throttledValid = await getSignUpPageGate(`/invite/${gateRaw}`, probeIp);
    expect(throttledValid).toEqual({
      mode: 'INVITE_REQUIRED',
      inviteToken: null,
      rateLimited: true,
    });

    // Without an invite token in ?next, getSignUpPageGate does not trip the invite lookup rate limit
    const plainSignUp = await getSignUpPageGate('/dashboard', probeIp);
    expect(plainSignUp).toEqual({
      mode: 'INVITE_REQUIRED',
      inviteToken: null,
    });
  });
});
