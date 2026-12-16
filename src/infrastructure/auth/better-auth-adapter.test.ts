import { APIError } from 'better-auth/api';
import { describe, expect, it } from 'vitest';
import { BetterAuthAdapter } from './better-auth-adapter';

describe('BetterAuthAdapter error mapping (Finding 3.1)', () => {
  it('maps Better Auth 429 APIError on signUpWithEmail and signInWithEmail to RATE_LIMITED', async () => {
    const adapter = new BetterAuthAdapter({
      api: {
        async signUpEmail() {
          throw new APIError('TOO_MANY_REQUESTS', { message: 'Rate limited' });
        },
        async signInEmail() {
          throw new APIError('TOO_MANY_REQUESTS', { message: 'Rate limited' });
        },
        async signOut() {},
        async revokeSessions() {},
        async getSession() {
          return null;
        },
      },
    } as never);

    expect(
      await adapter.signUpWithEmail({
        name: 'Asha',
        email: 'asha@billo.test',
        password: 'strong-password-123',
        headers: new Headers(),
      }),
    ).toMatchObject({ ok: false, reason: 'RATE_LIMITED' });

    expect(
      await adapter.signInWithEmail({
        email: 'asha@billo.test',
        password: 'strong-password-123',
        headers: new Headers(),
      }),
    ).toMatchObject({ ok: false, reason: 'RATE_LIMITED' });
  });

  it('distinguishes duplicate-email 422 from internal/DB-pool 422 errors', async () => {
    const dupAdapter = new BetterAuthAdapter({
      api: {
        async signUpEmail() {
          throw new APIError('UNPROCESSABLE_ENTITY', {
            message: 'User already exists. Use another email.',
          });
        },
        async signInEmail() {
          throw new Error('unused');
        },
        async signOut() {},
        async revokeSessions() {},
        async getSession() {
          return null;
        },
      },
    } as never);

    expect(
      await dupAdapter.signUpWithEmail({
        name: 'Asha',
        email: 'asha@billo.test',
        password: 'strong-password-123',
        headers: new Headers(),
      }),
    ).toMatchObject({ ok: false, reason: 'EMAIL_EXISTS' });

    const poolFailAdapter = new BetterAuthAdapter({
      api: {
        async signUpEmail() {
          throw new APIError('UNPROCESSABLE_ENTITY', { message: 'Failed to create user' });
        },
        async signInEmail() {
          throw new Error('unused');
        },
        async signOut() {},
        async revokeSessions() {},
        async getSession() {
          return null;
        },
      },
    } as never);

    expect(
      await poolFailAdapter.signUpWithEmail({
        name: 'Asha',
        email: 'asha@billo.test',
        password: 'strong-password-123',
        headers: new Headers(),
      }),
    ).toMatchObject({ ok: false, reason: 'INVALID_INPUT' });
  });
});
