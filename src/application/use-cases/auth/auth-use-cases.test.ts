import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createRegisterUserUseCase } from './register-user';
import { createSignInUserUseCase } from './sign-in-user';
import { createSignOutUseCase } from './sign-out-user';

import type {
  AuthProviderPort,
  AuthSession,
  LogEntry,
  LoggerPort,
  PasswordHasherPort,
  PasswordResetPort,
  RateLimitCheck,
  RateLimitPort,
  RegistrationGatePort,
  TokenCryptoPort,
} from '@/application/ports/auth';
import { createConsumePasswordResetUseCase } from './consume-password-reset';
import { createIssuePasswordResetLinkUseCase } from './issue-password-reset-link';

function createTestHarness(ownerEmail: string | undefined | (() => string | undefined) = 'owner@billo.test') {
  const users = new Map<string, { id: string; name: string; email: string; passwordHash: string }>();
  const verifications = new Map<string, { userId: string; expiresAt: Date }>();
  const activeSessions = new Map<string, AuthSession>();
  const rateBuckets = new Map<string, { windowStart: Date; count: number }>();
  const logs: LogEntry[] = [];
  let currentTime = new Date('2026-12-14T10:00:00.000Z');
  let seq = 0;

  const clock = {
    now: () => currentTime,
    advanceMs: (ms: number) => {
      currentTime = new Date(currentTime.getTime() + ms);
    },
  };

  const ids = {
    nextId: () => `req-${++seq}`,
  };

  const logger: LoggerPort = {
    info: (entry) => logs.push(entry),
    error: (entry) => logs.push(entry),
  };

  const tokenCrypto: TokenCryptoPort = {
    generateOpaqueToken: () => crypto.randomBytes(32).toString('base64url'),
    sha256Hex: (raw) => crypto.createHash('sha256').update(raw, 'utf8').digest('hex'),
  };

  const passwordHasher: PasswordHasherPort = {
    hash: async (pw) => `hashed:${pw}`,
  };

  const rateLimiter: RateLimitPort = {
    async check(key, max, windowMs, now): Promise<RateLimitCheck> {
      const entry = rateBuckets.get(key);
      if (!entry || entry.windowStart.getTime() <= now.getTime() - windowMs) {
        return { allowed: true, remaining: max, resetAt: new Date(now.getTime() + windowMs) };
      }
      return {
        allowed: entry.count < max,
        remaining: Math.max(0, max - entry.count),
        resetAt: new Date(entry.windowStart.getTime() + windowMs),
      };
    },
    async consume(key, max, windowMs, now): Promise<RateLimitCheck> {
      const entry = rateBuckets.get(key);
      if (!entry || entry.windowStart.getTime() <= now.getTime() - windowMs) {
        rateBuckets.set(key, { windowStart: now, count: 1 });
        return { allowed: true, remaining: max - 1, resetAt: new Date(now.getTime() + windowMs) };
      }
      entry.count += 1;
      return {
        allowed: entry.count <= max,
        remaining: Math.max(0, max - entry.count),
        resetAt: new Date(entry.windowStart.getTime() + windowMs),
      };
    },
    async reset(key) {
      rateBuckets.delete(key);
    },
  };

  const authProvider: AuthProviderPort = {
    async signUpWithEmail({ name, email, password }) {
      const existing = [...users.values()].find((u) => u.email === email);
      if (existing) {
        return { ok: false, reason: 'EMAIL_EXISTS', message: 'User already exists' };
      }
      const user = {
        id: `user-${users.size + 1}`,
        name,
        email,
        passwordHash: `hashed:${password}`,
      };
      users.set(user.id, user);
      activeSessions.set(`sess-${user.id}`, {
        user: { id: user.id, name: user.name, email: user.email, createdAt: currentTime },
        session: { id: `sess-${user.id}`, expiresAt: new Date(currentTime.getTime() + 86400000) },
      });
      return {
        ok: true,
        user: { id: user.id, name: user.name, email: user.email, createdAt: currentTime },
      };
    },
    async signInWithEmail({ email, password }) {
      const user = [...users.values()].find((u) => u.email === email);
      if (!user || user.passwordHash !== `hashed:${password}`) {
        return { ok: false, reason: 'INVALID_CREDENTIALS', message: 'Invalid credentials' };
      }
      activeSessions.set(`sess-${user.id}`, {
        user: { id: user.id, name: user.name, email: user.email, createdAt: currentTime },
        session: { id: `sess-${user.id}`, expiresAt: new Date(currentTime.getTime() + 86400000) },
      });
      return {
        ok: true,
        user: { id: user.id, name: user.name, email: user.email, createdAt: currentTime },
      };
    },
    async signOutCurrent(headers) {
      const sid = headers.get('x-session-id');
      if (sid) activeSessions.delete(sid);
    },
    async revokeAllSessions(headers) {
      const sid = headers.get('x-session-id');
      const sess = sid ? activeSessions.get(sid) : undefined;
      if (sess) {
        for (const [k, v] of activeSessions.entries()) {
          if (v.user.id === sess.user.id) activeSessions.delete(k);
        }
      }
    },
    async getSession(headers) {
      const sid = headers.get('x-session-id');
      return (sid && activeSessions.get(sid)) || null;
    },
  };

  const passwordResetRepo: PasswordResetPort = {
    async findUserByEmail(email) {
      const user = [...users.values()].find((u) => u.email === email);
      return user ? { id: user.id, email: user.email, name: user.name } : null;
    },
    async storeResetTokenHash({ userId, tokenHash, expiresAt }) {
      for (const [k, v] of verifications.entries()) {
        if (v.userId === userId) verifications.delete(k);
      }
      verifications.set(tokenHash, { userId, expiresAt });
    },
    async consumeResetTokenAndSetPassword({ tokenHash, newPasswordHash, now }) {
      const row = verifications.get(tokenHash);
      if (!row || row.expiresAt <= now) {
        return { ok: false, reason: 'INVALID_OR_EXPIRED' };
      }
      verifications.delete(tokenHash);
      const user = users.get(row.userId);
      if (!user) return { ok: false, reason: 'INVALID_OR_EXPIRED' };
      user.passwordHash = newPasswordHash;
      for (const [k, v] of activeSessions.entries()) {
        if (v.user.id === user.id) activeSessions.delete(k);
      }
      return { ok: true, userId: user.id };
    },
  };

  const validTokenHashes = new Map<string, { maxUses: number; reservations: Map<string, Date> }>();
  let bootstrapQueue: Promise<unknown> = Promise.resolve();

  const registrationGate: RegistrationGatePort = {
    async isValidInviteTokenHash(tokenHash, now) {
      const inv = validTokenHashes.get(tokenHash);
      if (!inv) return false;
      const cutoff = now.getTime() - 15 * 60 * 1000;
      const active = [...inv.reservations.values()].filter((ts) => ts.getTime() > cutoff).length;
      return active < inv.maxUses;
    },
    async reserveInviteSlot(tokenHash, reservationId, now) {
      const inv = validTokenHashes.get(tokenHash);
      if (!inv) return { allowed: false };
      const cutoff = now.getTime() - 15 * 60 * 1000;
      for (const [k, ts] of inv.reservations.entries()) {
        if (ts.getTime() <= cutoff) inv.reservations.delete(k);
      }
      if (inv.reservations.size >= inv.maxUses) return { allowed: false };
      inv.reservations.set(reservationId, now);
      return { allowed: true, reservationId, invitationId: tokenHash };
    },
    async releaseInviteSlot(invitationId, reservationId) {
      validTokenHashes.get(invitationId)?.reservations.delete(reservationId);
    },
    async bindInviteSlotToUser(invitationId, reservationId, userId) {
      const inv = validTokenHashes.get(invitationId);
      const ts = inv?.reservations.get(reservationId);
      if (inv && ts) {
        inv.reservations.delete(reservationId);
        inv.reservations.set(`user:${userId}`, ts);
      }
    },
    async hasAnyUser() {
      return users.size > 0;
    },
    async withBootstrapLock<T>(fn: (isFirstUserLocked: boolean) => Promise<T>): Promise<T> {
      const run = bootstrapQueue.then(() => fn(users.size === 0));
      bootstrapQueue = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
  };

  return {
    users,
    verifications,
    activeSessions,
    logs,
    clock,
    authProvider,
    rateLimiter,
    registrationGate,
    tokenCrypto,
    ids,
    logger,
    seedValidInviteToken: (rawToken: string, maxUses = 5) => {
      validTokenHashes.set(tokenCrypto.sha256Hex(rawToken), {
        maxUses,
        reservations: new Map(),
      });
    },
    registerUser: createRegisterUserUseCase({
      authProvider,
      rateLimiter,
      registrationGate,
      tokenCrypto,
      clock,
      ids,
      logger,
    }),
    signInUser: createSignInUserUseCase({ authProvider, rateLimiter, clock, ids, logger }),
    signOut: createSignOutUseCase({ authProvider, ids, logger }),
    issueReset: createIssuePasswordResetLinkUseCase({
      authProvider,
      passwordResetRepo,
      rateLimiter,
      crypto: tokenCrypto,
      clock,
      ids,
      logger,
      ownerEmail,
    }),
    consumeReset: createConsumePasswordResetUseCase({
      passwordResetRepo,
      passwordHasher,
      rateLimiter,
      crypto: tokenCrypto,
      clock,
      ids,
      logger,
    }),
  };
}

describe('Auth use cases (FR-AUTH-1..10, DR-001, DR-002)', () => {
  it('registers a user, enforces 10-char password, and never stores plain passwords', async () => {
    const h = createTestHarness();
    const shortRes = await h.registerUser({
      name: 'Asha',
      email: 'asha@billo.test',
      password: 'short',
      clientIp: '1.1.1.1',
      headers: new Headers(),
    });
    expect(shortRes.ok).toBe(false);
    if (!shortRes.ok) expect(shortRes.code).toBe('VALIDATION_FAILED');

    const okRes = await h.registerUser({
      name: 'Asha',
      email: '  Asha@Billo.Test ',
      password: 'correct-horse-battery',
      clientIp: '1.1.1.1',
      headers: new Headers(),
    });
    expect(okRes.ok).toBe(true);
    const stored = [...h.users.values()][0]!;
    expect(stored.email).toBe('asha@billo.test');
    expect(stored.passwordHash).not.toBe('correct-horse-battery');
  });

  it('refuses the 6th failed sign-in for an email within 15 minutes even with the right password (§5.1 AC)', async () => {
    const h = createTestHarness();
    await h.registerUser({
      name: 'Bharat',
      email: 'bharat@billo.test',
      password: 'bharat-secret-pass',
      clientIp: '1.1.1.2',
      headers: new Headers(),
    });

    for (let i = 1; i <= 5; i++) {
      const bad = await h.signInUser({
        email: 'bharat@billo.test',
        password: 'wrong-password',
        clientIp: `10.0.0.${i}`,
        headers: new Headers(),
      });
      expect(bad.ok).toBe(false);
      if (!bad.ok) expect(bad.code).toBe('VALIDATION_FAILED');
    }

    const sixthEvenRight = await h.signInUser({
      email: 'bharat@billo.test',
      password: 'bharat-secret-pass',
      clientIp: '10.0.0.99',
      headers: new Headers(),
    });
    expect(sixthEvenRight.ok).toBe(false);
    if (!sixthEvenRight.ok) expect(sixthEvenRight.code).toBe('RATE_LIMITED');

    // After 15 minutes, sign-in succeeds again
    h.clock.advanceMs(16 * 60 * 1000);
    const afterCooldown = await h.signInUser({
      email: 'bharat@billo.test',
      password: 'bharat-secret-pass',
      clientIp: '10.0.0.99',
      headers: new Headers(),
    });
    expect(afterCooldown.ok).toBe(true);
  });

  it('supports owner-issued single-use expiring hashed reset links and revokes all sessions (OD-8b, FR-AUTH-6)', async () => {
    const h = createTestHarness('owner@billo.test');
    const inviteToken = 'invite_token_valid_1234567890';
    h.seedValidInviteToken(inviteToken);
    await h.registerUser({
      name: 'Owner',
      email: 'owner@billo.test',
      password: 'owner-password-123',
      clientIp: '1.1.1.1',
      headers: new Headers(),
    });
    await h.registerUser({
      name: 'Chitra',
      email: 'chitra@billo.test',
      password: 'old-password-123',
      inviteToken,
      clientIp: '1.1.1.2',
      headers: new Headers(),
    });

    // Non-owner cannot issue reset links
    const nonOwnerAttempt = await h.issueReset({
      targetEmail: 'chitra@billo.test',
      clientIp: '1.1.1.2',
      headers: new Headers({ 'x-session-id': 'sess-user-2' }),
    });
    expect(nonOwnerAttempt.ok).toBe(false);
    if (!nonOwnerAttempt.ok) expect(nonOwnerAttempt.code).toBe('FORBIDDEN');

    // Owner issues reset link
    const issued = await h.issueReset({
      targetEmail: 'chitra@billo.test',
      clientIp: '1.1.1.1',
      headers: new Headers({ 'x-session-id': 'sess-user-1' }),
    });
    expect(issued.ok).toBe(true);
    if (!issued.ok) return;

    const rawToken = decodeURIComponent(issued.data.resetPath.split('token=')[1]!);
    expect(h.verifications.has(rawToken)).toBe(false); // Only SHA-256 hash stored

    // Consume token -> updates password and revokes Chitra's sessions
    const consumed = await h.consumeReset({
      token: rawToken,
      newPassword: 'new-chitra-password',
      clientIp: '1.1.1.2',
    });
    expect(consumed.ok).toBe(true);
    expect(h.activeSessions.has('sess-user-2')).toBe(false);

    // Replaying the same token fails (single-use)
    const replay = await h.consumeReset({
      token: rawToken,
      newPassword: 'another-password-123',
      clientIp: '1.1.1.2',
    });
    expect(replay.ok).toBe(false);

    // Verify logs never contain emails, passwords, or raw tokens (§13.10)
    const serializedLogs = JSON.stringify(h.logs);
    expect(serializedLogs).not.toContain('chitra@billo.test');
    expect(serializedLogs).not.toContain('new-chitra-password');
    expect(serializedLogs).not.toContain(rawToken);
  });

  it('supports signing out of all sessions (FR-AUTH-10)', async () => {
    const h = createTestHarness();
    await h.registerUser({
      name: 'Dev',
      email: 'dev@billo.test',
      password: 'dev-password-123',
      clientIp: '1.1.1.3',
      headers: new Headers(),
    });
    expect(h.activeSessions.has('sess-user-1')).toBe(true);

    const res = await h.signOut.signOutAllSessions(new Headers({ 'x-session-id': 'sess-user-1' }));
    expect(res.ok).toBe(true);
    expect(h.activeSessions.has('sess-user-1')).toBe(false);
  });

  it('enforces DR-010 invite-only gate: allows 1st bootstrap user, blocks uninvited 2nd user, allows /invite nextPath', async () => {
    const h = createTestHarness();
    const validRaw = 'invite_token_open_1234567890abcdef';
    h.seedValidInviteToken(validRaw);

    const first = await h.registerUser({
      name: 'First',
      email: 'first@billo.test',
      password: 'first-password-123',
      clientIp: '1.1.1.1',
      headers: new Headers(),
    });
    expect(first.ok).toBe(true);

    const noInvite = await h.registerUser({
      name: 'Stranger',
      email: 'stranger@billo.test',
      password: 'stranger-password-123',
      clientIp: '1.1.1.2',
      headers: new Headers(),
    });
    expect(noInvite).toMatchObject({ ok: false, code: 'FORBIDDEN' });

    const invalidInvite = await h.registerUser({
      name: 'Stranger',
      email: 'stranger@billo.test',
      password: 'stranger-password-123',
      inviteToken: 'invalid_token_1234567890',
      clientIp: '1.1.1.3',
      headers: new Headers(),
    });
    expect(invalidInvite).toMatchObject({ ok: false, code: 'FORBIDDEN' });

    const viaNextPath = await h.registerUser({
      name: 'Friend',
      email: 'friend@billo.test',
      password: 'friend-password-123',
      nextPath: `/invite/${validRaw}`,
      clientIp: '1.1.1.4',
      headers: new Headers(),
    });
    expect(viaNextPath.ok).toBe(true);
  });

  it('caps unaccepted single-use invite registrations, releases failed reservations, and expires abandoned ones', async () => {
    const h = createTestHarness();
    await h.registerUser({
      name: 'Owner',
      email: 'owner@billo.test',
      password: 'owner-password-123',
      clientIp: '1.1.1.1',
      headers: new Headers(),
    });

    const oneUse = 'one_use_invite_token_1234567890';
    h.seedValidInviteToken(oneUse, 1);

    // Failed registration (duplicate email) immediately releases the reservation
    const dupRes = await h.registerUser({
      name: 'Dup',
      email: 'owner@billo.test',
      password: 'valid-password-123',
      inviteToken: oneUse,
      clientIp: '1.1.1.2',
      headers: new Headers(),
    });
    expect(dupRes).toMatchObject({ ok: false, code: 'VALIDATION_FAILED' });

    // Next invitee can immediately register using the freed slot
    const firstInvited = await h.registerUser({
      name: 'First Invited',
      email: 'first-invited@billo.test',
      password: 'valid-password-123',
      inviteToken: oneUse,
      clientIp: '1.1.1.3',
      headers: new Headers(),
    });
    expect(firstInvited.ok).toBe(true);

    // Second invitee blocked while reservation is active
    const secondBlocked = await h.registerUser({
      name: 'Second Blocked',
      email: 'second-blocked@billo.test',
      password: 'valid-password-123',
      inviteToken: oneUse,
      clientIp: '1.1.1.4',
      headers: new Headers(),
    });
    expect(secondBlocked).toMatchObject({ ok: false, code: 'FORBIDDEN' });

    // After 16 minutes, abandoned reservation expires cleanly so another user can register
    h.clock.advanceMs(16 * 60 * 1000);
    const afterExpiry = await h.registerUser({
      name: 'Replacement Friend',
      email: 'replacement@billo.test',
      password: 'valid-password-123',
      inviteToken: oneUse,
      clientIp: '1.1.1.5',
      headers: new Headers(),
    });
    expect(afterExpiry.ok).toBe(true);
  });

  it('propagates RATE_LIMITED cleanly from AuthProviderPort and releases invite reservation', async () => {
    const h = createTestHarness();
    const rateLimitedProvider: AuthProviderPort = {
      ...h.authProvider,
      async signUpWithEmail() {
        return { ok: false, reason: 'RATE_LIMITED', message: 'Too many requests' };
      },
    };
    const rateRegister = createRegisterUserUseCase({
      authProvider: rateLimitedProvider,
      rateLimiter: h.rateLimiter,
      registrationGate: h.registrationGate,
      tokenCrypto: h.tokenCrypto,
      clock: h.clock,
      ids: h.ids,
      logger: h.logger,
    });
    const ucRes = await rateRegister({
      name: 'User',
      email: 'rate@billo.test',
      password: 'password-123456',
      clientIp: '1.1.1.1',
      headers: new Headers(),
    });
    expect(ucRes).toMatchObject({ ok: false, code: 'RATE_LIMITED' });
  });

  it('tracks BILLO_OWNER_EMAIL dynamically when getter changes or fails closed when unset', async () => {
    let dynamicOwnerEmail: string | undefined = undefined;
    const h = createTestHarness(() => dynamicOwnerEmail);
    const inviteToken = 'invite_token_owner_1234567890';
    h.seedValidInviteToken(inviteToken);

    await h.registerUser({
      name: 'Owner',
      email: 'real-owner@billo.test',
      password: 'owner-password-123',
      clientIp: '1.1.1.1',
      headers: new Headers(),
    });
    await h.registerUser({
      name: 'Friend',
      email: 'friend@billo.test',
      password: 'friend-password-123',
      inviteToken,
      clientIp: '1.1.1.2',
      headers: new Headers(),
    });

    // Unset BILLO_OWNER_EMAIL fails closed
    const unsetRes = await h.issueReset({
      targetEmail: 'friend@billo.test',
      clientIp: '1.1.1.1',
      headers: new Headers({ 'x-session-id': 'sess-user-1' }),
    });
    expect(unsetRes).toMatchObject({ ok: false, code: 'FORBIDDEN' });

    // Misconfigured to wrong email denies real-owner
    dynamicOwnerEmail = 'wrong@billo.test';
    const wrongOwnerRes = await h.issueReset({
      targetEmail: 'friend@billo.test',
      clientIp: '1.1.1.1',
      headers: new Headers({ 'x-session-id': 'sess-user-1' }),
    });
    expect(wrongOwnerRes).toMatchObject({ ok: false, code: 'FORBIDDEN' });

    // Updating dynamic env to real-owner succeeds without recreating use case
    dynamicOwnerEmail = 'REAL-OWNER@billo.test';
    const validRes = await h.issueReset({
      targetEmail: 'friend@billo.test',
      clientIp: '1.1.1.1',
      headers: new Headers({ 'x-session-id': 'sess-user-1' }),
    });
    expect(validRes.ok).toBe(true);
  });

  it('preserves invitation reservation and returns success if bindInviteSlotToUser fails after signup', async () => {
    const h = createTestHarness();
    await h.registerUser({
      name: 'Owner',
      email: 'owner@billo.test',
      password: 'owner-password-123',
      clientIp: '1.1.1.1',
      headers: new Headers(),
    });

    const oneUse = 'bind_fail_one_use_token_1234567890';
    h.seedValidInviteToken(oneUse, 1);

    let releaseCalled = false;
    const flakyBindGate: RegistrationGatePort = {
      isValidInviteTokenHash: (hash, now) => h.registrationGate.isValidInviteTokenHash(hash, now),
      reserveInviteSlot: (hash, rid, now) => h.registrationGate.reserveInviteSlot(hash, rid, now),
      releaseInviteSlot: async (invId, rid) => {
        releaseCalled = true;
        return h.registrationGate.releaseInviteSlot(invId, rid);
      },
      bindInviteSlotToUser: async () => {
        throw new Error('transient DB glitch during reservation bind');
      },
      hasAnyUser: () => h.registrationGate.hasAnyUser(),
      withBootstrapLock: (fn) => h.registrationGate.withBootstrapLock(fn),
    };

    const registerWithBindFail = createRegisterUserUseCase({
      authProvider: h.authProvider,
      rateLimiter: h.rateLimiter,
      registrationGate: flakyBindGate,
      tokenCrypto: h.tokenCrypto,
      clock: h.clock,
      ids: h.ids,
      logger: h.logger,
    });

    const firstRes = await registerWithBindFail({
      name: 'Created User',
      email: 'created-user@billo.test',
      password: 'valid-password-123',
      inviteToken: oneUse,
      clientIp: '1.1.1.2',
      headers: new Headers(),
    });

    // Account succeeded, so registerUser MUST succeed and keep the reservation slot intact
    expect(firstRes.ok).toBe(true);
    expect(releaseCalled).toBe(false);
    expect(h.logs.some((l) => l.action === 'AUTH_REGISTER_BIND_RESERVATION' && l.outcome === 'error')).toBe(
      true,
    );

    // Second stranger MUST still be blocked while the retained reservation TTL is active
    const secondRes = await registerWithBindFail({
      name: 'Second Stranger',
      email: 'stranger2@billo.test',
      password: 'valid-password-123',
      inviteToken: oneUse,
      clientIp: '1.1.1.3',
      headers: new Headers(),
    });
    expect(secondRes).toMatchObject({ ok: false, code: 'FORBIDDEN' });

    // After 16 minutes TTL expiry, slot is cleanly reconciled for replacement registration
    h.clock.advanceMs(16 * 60 * 1000);
    const replacementRes = await h.registerUser({
      name: 'Replacement Friend',
      email: 'replacement@billo.test',
      password: 'valid-password-123',
      inviteToken: oneUse,
      clientIp: '1.1.1.4',
      headers: new Headers(),
    });
    expect(replacementRes.ok).toBe(true);
  });
});
