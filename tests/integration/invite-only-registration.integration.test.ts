import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, describe, expect, it } from 'vitest';
import { createRegisterUserUseCase } from '@/application/use-cases/auth/register-user';
import { createSignInUserUseCase } from '@/application/use-cases/auth/sign-in-user';
import { handleAuthPost } from '@/composition/auth';
import { createBetterAuth } from '@/infrastructure/auth/better-auth';
import { BetterAuthAdapter } from '@/infrastructure/auth/better-auth-adapter';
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

function buildUseCasesForClient(db: PrismaClient) {
  const tokenCrypto = new NodeTokenCrypto();
  const rateLimiter = new PostgresRateLimiter(db);
  const registrationGate = new PostgresRegistrationGate(db);
  const authProvider = new BetterAuthAdapter(createBetterAuth(db));
  const clock = new SystemClock();
  const ids = new UuidGenerator();

  return {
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
  });

  it('allows single first-account bootstrap on an empty DB and prevents concurrent double bootstrap', async () => {
    const baseUrl = resolveIntegrationTestDatabaseUrl(process.env);
    if (!baseUrl) {
      throw new Error('Expected disposable TEST_DATABASE_URL');
    }

    const withIsolatedDb = async (fn: (db: PrismaClient) => Promise<void>) => {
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
        await fn(tempPrisma);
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
  }, 60_000);
});
