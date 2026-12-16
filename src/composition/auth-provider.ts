import { cache } from 'react';
import type { AuthProviderPort, AuthSession } from '@/application/ports/auth';
import { BetterAuthAdapter } from '@/infrastructure/auth/better-auth-adapter';

const baseProvider = new BetterAuthAdapter();

const getCachedSessionByCookie = cache(
  async (_cookieHeader: string, headers: Headers): Promise<AuthSession | null> => {
    return baseProvider.getSession(headers);
  },
);

/**
 * Request-scoped session deduplication: layout, page, and use cases
 * share one Neon session check per HTTP request while keeping strict
 * server-side validation on every request (FR-AUTH-5).
 */
export const requestCachedAuthProvider: AuthProviderPort = {
  signUpWithEmail: (input) => baseProvider.signUpWithEmail(input),
  signInWithEmail: (input) => baseProvider.signInWithEmail(input),
  signOutCurrent: (headers) => baseProvider.signOutCurrent(headers),
  revokeAllSessions: (headers) => baseProvider.revokeAllSessions(headers),
  getSession(headers: Headers): Promise<AuthSession | null> {
    const cookieKey = headers.get('cookie') ?? '';
    return getCachedSessionByCookie(cookieKey, headers);
  },
};
