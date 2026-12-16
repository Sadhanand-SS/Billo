import type { PrismaClient } from '@prisma/client';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { nextCookies } from 'better-auth/next-js';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '@/domain/auth/password-policy';
import { prisma } from '@/infrastructure/db/prisma';

const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30;
const ONE_DAY_SECONDS = 60 * 60 * 24;

const baseUrl = process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? '';
const isHttpsDeployment = baseUrl.startsWith('https://') || process.env.VERCEL === '1';

export function createBetterAuth(db: PrismaClient = prisma) {
  return betterAuth({
    database: prismaAdapter(db, {
      provider: 'postgresql',
    }),
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: baseUrl || undefined,
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
      revokeSessionsOnPasswordReset: true,
    },
    session: {
      expiresIn: THIRTY_DAYS_SECONDS,
      updateAge: ONE_DAY_SECONDS,
    },
    advanced: {
      useSecureCookies: isHttpsDeployment,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
      },
    },
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 900,
      max: 100,
      customRules: {
        '/sign-in/email': {
          window: 900,
          max: 20,
        },
        '/sign-up/email': {
          window: 3600,
          max: 5,
        },
      },
    },
    plugins: [nextCookies()],
  });
}

export const auth = createBetterAuth();
