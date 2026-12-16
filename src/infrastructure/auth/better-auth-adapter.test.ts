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
});
