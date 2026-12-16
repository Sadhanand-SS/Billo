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
import { NodeTokenCrypto } from '@/infrastructure/crypto/node-crypto';
import { StructuredJsonLogger, SystemClock, UuidGenerator } from '@/infrastructure/logging/json-logger';
import { PrismaUserPreferenceRepository } from '@/infrastructure/preferences/prisma-user-preference-repo';
import { canRegister } from '@/domain/policies/can-register';
import { isOwnerEmail } from '@/domain/policies/is-owner-email';

const authProvider = requestCachedAuthProvider;
const passwordResetRepo = new PrismaPasswordResetRepository();
const passwordHasher = new BetterAuthPasswordHasher();
const rateLimiter = new PostgresRateLimiter();
const tokenCrypto = new NodeTokenCrypto();
const clock = new SystemClock();
const ids = new UuidGenerator();
const logger = new StructuredJsonLogger();
const userPreferenceRepo = new PrismaUserPreferenceRepository();

export const authUseCases = {
  registerUser: createRegisterUserUseCase({
    authProvider,
    rateLimiter,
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
    ownerEmail: process.env.BILLO_OWNER_EMAIL,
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

const nextAuthHandlers = toNextJsHandler(auth.handler);

export async function handleAuthGet(request: Request): Promise<Response> {
  return nextAuthHandlers.GET(request);
}

export async function handleAuthPost(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname.endsWith('/sign-up/email')) {
    const cloned = request.clone();
    let email = '';
    try {
      const body = (await cloned.json()) as { email?: unknown };
      if (typeof body.email === 'string') {
        email = body.email;
      }
    } catch {
      // Let Better Auth validate malformed JSON
    }
    const decision = canRegister({ email });
    if (!decision.allowed) {
      return Response.json(
        { code: decision.code, message: decision.reason },
        { status: 403 },
      );
    }
  }
  return nextAuthHandlers.POST(request);
}
