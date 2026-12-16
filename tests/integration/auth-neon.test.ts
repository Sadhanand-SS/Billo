import { testDatabaseUrl } from './test-db-bootstrap';
import crypto from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createConsumePasswordResetUseCase } from '@/application/use-cases/auth/consume-password-reset';
import { createIssuePasswordResetLinkUseCase } from '@/application/use-cases/auth/issue-password-reset-link';
import { createRegisterUserUseCase } from '@/application/use-cases/auth/register-user';
import { createSignInUserUseCase } from '@/application/use-cases/auth/sign-in-user';
import {
  BetterAuthAdapter,
  BetterAuthPasswordHasher,
  PrismaPasswordResetRepository,
} from '@/infrastructure/auth/better-auth-adapter';
import { PostgresRateLimiter } from '@/infrastructure/auth/rate-limiter';
import { PostgresRegistrationGate } from '@/infrastructure/auth/registration-gate';
import { NodeTokenCrypto } from '@/infrastructure/crypto/node-crypto';
import { prisma } from '@/infrastructure/db/prisma';
import { SystemClock, UuidGenerator } from '@/infrastructure/logging/json-logger';

const runIntegration = Boolean(testDatabaseUrl);

describe.skipIf(!runIntegration)('PostgreSQL Auth integration', () => {
  const uniqueSuffix = crypto.randomBytes(6).toString('hex');
  const testEmail = `billo-auth-test-${uniqueSuffix}@example.com`;
  const testIp = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
  const createdUserIds: string[] = [];

  const authProvider = new BetterAuthAdapter();
  const passwordResetRepo = new PrismaPasswordResetRepository();
  const passwordHasher = new BetterAuthPasswordHasher();
  const rateLimiter = new PostgresRateLimiter();
  const registrationGate = new PostgresRegistrationGate();
  const tokenCrypto = new NodeTokenCrypto();
  const clock = new SystemClock();
  const ids = new UuidGenerator();
  const silentLogger = { info() {}, error() {} };

  const registerUser = createRegisterUserUseCase({
    authProvider,
    rateLimiter,
    registrationGate,
    tokenCrypto,
    clock,
    ids,
    logger: silentLogger,
  });
  const signInUser = createSignInUserUseCase({
    authProvider,
    rateLimiter,
    clock,
    ids,
    logger: silentLogger,
  });

  let ephemeralInviterId: string | null = null;
  let ephemeralGroupId: string | null = null;
  let ephemeralInviteId: string | null = null;

  afterAll(async () => {
    if (ephemeralInviteId) {
      await prisma.invitation.deleteMany({ where: { id: ephemeralInviteId } });
    }
    if (ephemeralGroupId) {
      await prisma.expenseGroup.deleteMany({ where: { id: ephemeralGroupId } });
    }
    for (const userId of createdUserIds) {
      await prisma.session.deleteMany({ where: { userId } });
      await prisma.account.deleteMany({ where: { userId } });
      await prisma.verification.deleteMany({ where: { identifier: `billo-reset:${userId}` } });
      await prisma.userPreference.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    }
    if (ephemeralInviterId) {
      await prisma.user.deleteMany({ where: { id: ephemeralInviterId } });
    }
    await prisma.billoRateLimit.deleteMany({
      where: {
        key: {
          in: [
            `signup:ip:${testIp}`,
            `signin:ip:${testIp}`,
            `signin:email:${testEmail}`,
            `reset-issue:ip:${testIp}`,
            `reset-consume:ip:${testIp}`,
          ],
        },
      },
    });
    await prisma.rateLimit.deleteMany({
      where: {
        OR: [{ key: { contains: testEmail } }, { key: { contains: testIp } }],
      },
    });
    await prisma.$disconnect();
  });

  it('registers, hashes password, rejects duplicate email, signs in, resets password, and enforces rate limit', async () => {
    // Seed an open invitation (when other integration tests already populated users, DR-010 requires an invite)
    const inviterId = crypto.randomUUID();
    const groupId = crypto.randomUUID();
    const rawInvite = tokenCrypto.generateOpaqueToken();
    const tokenHash = tokenCrypto.sha256Hex(rawInvite);
    await prisma.user.create({
      data: {
        id: inviterId,
        name: 'AuthTest Inviter',
        email: `inviter-${uniqueSuffix}@example.com`,
        emailVerified: true,
      },
    });
    ephemeralInviterId = inviterId;
    await prisma.expenseGroup.create({
      data: { id: groupId, name: 'AuthTest Group', createdBy: inviterId },
    });
    ephemeralGroupId = groupId;
    const invRow = await prisma.invitation.create({
      data: {
        groupId,
        tokenHash,
        createdBy: inviterId,
        expiresAt: new Date(Date.now() + 86_400_000),
        maxUses: 2,
      },
    });
    ephemeralInviteId = invRow.id;

    // 1. Register valid user via invitation token
    const reg = await registerUser({
      name: 'Test Friend',
      email: testEmail,
      password: 'valid-password-123',
      inviteToken: rawInvite,
      clientIp: testIp,
      headers: new Headers(),
    });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;
    createdUserIds.push(reg.data.userId);

    // Password is stored hashed, never plaintext (FR-AUTH-3)
    const account = await prisma.account.findFirst({
      where: { userId: reg.data.userId, providerId: 'credential' },
    });
    expect(account?.password).toBeTruthy();
    expect(account?.password).not.toBe('valid-password-123');

    // 2. Duplicate email (including uppercase) rejected
    const dup = await registerUser({
      name: 'Duplicate',
      email: testEmail.toUpperCase(),
      password: 'another-password-123',
      inviteToken: rawInvite,
      clientIp: testIp,
      headers: new Headers(),
    });
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.code).toBe('VALIDATION_FAILED');

    // 3. Sign in with valid credentials succeeds
    const loginOk = await signInUser({
      email: testEmail,
      password: 'valid-password-123',
      clientIp: testIp,
      headers: new Headers(),
    });
    expect(loginOk.ok).toBe(true);

    // 4. Owner-issued password reset consumes once and revokes sessions
    const issueReset = createIssuePasswordResetLinkUseCase({
      authProvider: {
        signUpWithEmail: (i) => authProvider.signUpWithEmail(i),
        signInWithEmail: (i) => authProvider.signInWithEmail(i),
        signOutCurrent: (h) => authProvider.signOutCurrent(h),
        revokeAllSessions: (h) => authProvider.revokeAllSessions(h),
        async getSession() {
          return {
            user: {
              id: reg.data.userId,
              name: 'Owner',
              email: testEmail,
              createdAt: new Date(),
            },
            session: { id: 'test-sess', expiresAt: new Date(Date.now() + 60000) },
          };
        },
      },
      passwordResetRepo,
      rateLimiter,
      crypto: tokenCrypto,
      clock,
      ids,
      logger: silentLogger,
      ownerEmail: testEmail,
    });
    const consumeReset = createConsumePasswordResetUseCase({
      passwordResetRepo,
      passwordHasher,
      rateLimiter,
      crypto: tokenCrypto,
      clock,
      ids,
      logger: silentLogger,
    });

    const issued = await issueReset({
      targetEmail: testEmail,
      clientIp: testIp,
      headers: new Headers(),
    });
    expect(issued.ok).toBe(true);
    if (!issued.ok) return;

    const rawToken = decodeURIComponent(issued.data.resetPath.split('token=')[1]!);
    const consumed = await consumeReset({
      token: rawToken,
      newPassword: 'rotated-password-456',
      clientIp: testIp,
    });
    expect(consumed.ok).toBe(true);

    // Replay rejected
    const replay = await consumeReset({
      token: rawToken,
      newPassword: 'rotated-password-789',
      clientIp: testIp,
    });
    expect(replay.ok).toBe(false);

    // Login with new password succeeds
    const loginNew = await signInUser({
      email: testEmail,
      password: 'rotated-password-456',
      clientIp: testIp,
      headers: new Headers(),
    });
    expect(loginNew.ok).toBe(true);

    // 5. 5 failed attempts -> 6th refused even with right password
    for (let i = 0; i < 5; i++) {
      const bad = await signInUser({
        email: testEmail,
        password: 'wrong-password-000',
        clientIp: testIp,
        headers: new Headers(),
      });
      expect(bad.ok).toBe(false);
      if (!bad.ok) expect(bad.code).toBe('VALIDATION_FAILED');
    }

    const sixth = await signInUser({
      email: testEmail,
      password: 'rotated-password-456',
      clientIp: testIp,
      headers: new Headers(),
    });
    expect(sixth.ok).toBe(false);
    if (!sixth.ok) expect(sixth.code).toBe('RATE_LIMITED');
  }, 30000);
});
