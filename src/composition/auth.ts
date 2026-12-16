import { toNextJsHandler } from 'better-auth/next-js';
import type { AuthSession } from '@/application/ports/auth';
import { createConsumePasswordResetUseCase } from '@/application/use-cases/auth/consume-password-reset';
import { createIssuePasswordResetLinkUseCase } from '@/application/use-cases/auth/issue-password-reset-link';
import { createRegisterUserUseCase } from '@/application/use-cases/auth/register-user';
import { createSignInUserUseCase } from '@/application/use-cases/auth/sign-in-user';
import { createSignOutUseCase } from '@/application/use-cases/auth/sign-out-user';
import { auth } from '@/infrastructure/auth/better-auth';
import {
  BetterAuthPasswordHasher,
  PrismaPasswordResetRepository,
} from '@/infrastructure/auth/better-auth-adapter';
import { requestCachedAuthProvider } from '@/composition/auth-provider';
import { PostgresRateLimiter } from '@/infrastructure/auth/rate-limiter';
import { PostgresRegistrationGate } from '@/infrastructure/auth/registration-gate';
import { NodeTokenCrypto } from '@/infrastructure/crypto/node-crypto';
import { StructuredJsonLogger, SystemClock, UuidGenerator } from '@/infrastructure/logging/json-logger';
import { PrismaUserPreferenceRepository } from '@/infrastructure/preferences/prisma-user-preference-repo';
import { extractInviteTokenFromNextPath } from '@/domain/auth/safe-next-path';
import { INVITATION_LOOKUP_RATE_LIMIT } from '@/domain/invitations/invitation-state';
import { canRegister } from '@/domain/policies/can-register';
import { isOwnerEmail } from '@/domain/policies/is-owner-email';

const authProvider = requestCachedAuthProvider;
const passwordResetRepo = new PrismaPasswordResetRepository();
const passwordHasher = new BetterAuthPasswordHasher();
const rateLimiter = new PostgresRateLimiter();
const registrationGate = new PostgresRegistrationGate();
const tokenCrypto = new NodeTokenCrypto();
const clock = new SystemClock();
const ids = new UuidGenerator();
const logger = new StructuredJsonLogger();
const userPreferenceRepo = new PrismaUserPreferenceRepository();

export const authUseCases = {
  registerUser: createRegisterUserUseCase({
    authProvider,
    rateLimiter,
    registrationGate,
    tokenCrypto,
    clock,
    ids,
    logger,
  }),
  signInUser: createSignInUserUseCase({
    authProvider,
    rateLimiter,
    clock,
    ids,
    logger,
  }),
  signOut: createSignOutUseCase({
    authProvider,
    ids,
    logger,
  }),
  issuePasswordResetLink: createIssuePasswordResetLinkUseCase({
    authProvider,
    passwordResetRepo,
    rateLimiter,
    crypto: tokenCrypto,
    clock,
    ids,
    logger,
    ownerEmail: () => process.env.BILLO_OWNER_EMAIL,
  }),
  consumePasswordReset: createConsumePasswordResetUseCase({
    passwordResetRepo,
    passwordHasher,
    rateLimiter,
    crypto: tokenCrypto,
    clock,
    ids,
    logger,
  }),
};

export async function getServerSession(headers: Headers): Promise<AuthSession | null> {
  return authProvider.getSession(headers);
}

import type { ThemeModeValue } from '@/application/ports/preferences';

export async function getUserPreferences(userId: string) {
  return userPreferenceRepo.getOrDefault(userId);
}

export async function setUserThemeMode(userId: string, themeMode: ThemeModeValue): Promise<void> {
  return userPreferenceRepo.setThemeMode(userId, themeMode);
}

export function isConfiguredOwner(email: string): boolean {
  return isOwnerEmail(email, process.env.BILLO_OWNER_EMAIL);
}

export async function getSignUpPageGate(
  nextPath: string | undefined,
  clientIp = '127.0.0.1',
): Promise<{
  mode: 'BOOTSTRAP' | 'INVITED' | 'INVITE_REQUIRED';
  inviteToken: string | null;
  rateLimited?: boolean;
}> {
  const inviteToken = extractInviteTokenFromNextPath(nextPath);
  if (inviteToken) {
    const now = clock.now();
    const limit = await rateLimiter.consume(
      `invite-lookup:ip:${clientIp}`,
      INVITATION_LOOKUP_RATE_LIMIT.max,
      INVITATION_LOOKUP_RATE_LIMIT.windowMs,
      now,
    );
    if (!limit.allowed) {
      return { mode: 'INVITE_REQUIRED', inviteToken: null, rateLimited: true };
    }
    const valid = await registrationGate.isValidInviteTokenHash(
      tokenCrypto.sha256Hex(inviteToken),
      now,
    );
    if (valid) {
      return { mode: 'INVITED', inviteToken };
    }
  }
  const hasUsers = await registrationGate.hasAnyUser();
  if (!hasUsers) {
    return { mode: 'BOOTSTRAP', inviteToken: null };
  }
  const policy = canRegister({ hasValidInvitation: false, isFirstUser: false });
  return {
    mode: policy.allowed ? 'BOOTSTRAP' : 'INVITE_REQUIRED',
    inviteToken: null,
  };
}

const nextAuthHandlers = toNextJsHandler(auth.handler);

const ALLOWED_AUTH_GETS = new Set(['/api/auth/get-session', '/api/auth/ok']);
const ALLOWED_AUTH_POSTS = new Set(['/api/auth/sign-out']);

export async function handleAuthGet(request: Request): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (!ALLOWED_AUTH_GETS.has(pathname)) {
    return new Response(null, { status: 404 });
  }
  return nextAuthHandlers.GET(request);
}

/**
 * RC-14: Close direct Better Auth POST endpoints (`/sign-up/email`, `/sign-in/email`, etc.)
 * via strict allow-listing so all sign-up and login enforcement runs exclusively through Billo's
 * gated Server Actions and use cases.
 */
export async function handleAuthPost(request: Request): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (!ALLOWED_AUTH_POSTS.has(pathname)) {
    return new Response(null, { status: 404 });
  }
  return nextAuthHandlers.POST(request);
}
