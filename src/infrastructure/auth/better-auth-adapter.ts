import { APIError } from 'better-auth/api';
import { hashPassword } from 'better-auth/crypto';
import crypto from 'node:crypto';
import type {
  AuthProviderPort,
  AuthSession,
  PasswordHasherPort,
  PasswordResetPort,
  SignInProviderResult,
  SignUpProviderResult,
} from '@/application/ports/auth';
import { prisma } from '@/infrastructure/db/prisma';
import { auth } from './better-auth';

const RESET_IDENTIFIER_PREFIX = 'billo-reset:';

export class BetterAuthAdapter implements AuthProviderPort {
  constructor(private readonly authInstance = auth) {}

  async signUpWithEmail(input: {
    name: string;
    email: string;
    password: string;
    headers: Headers;
  }): Promise<SignUpProviderResult> {
    try {
      const response = await this.authInstance.api.signUpEmail({
        body: {
          name: input.name,
          email: input.email,
          password: input.password,
        },
        headers: input.headers,
      });

      return {
        ok: true,
        user: {
          id: response.user.id,
          name: response.user.name,
          email: response.user.email,
          createdAt: new Date(response.user.createdAt),
        },
      };
    } catch (error) {
      if (error instanceof APIError) {
        const message = error.message || 'Could not create account.';
        if (error.statusCode === 429) {
          return { ok: false, reason: 'RATE_LIMITED', message };
        }
        if (
          message.toLowerCase().includes('already exists') ||
          message.toLowerCase().includes('unique') ||
          message.toLowerCase().includes('duplicate')
        ) {
          return { ok: false, reason: 'EMAIL_EXISTS', message };
        }
        return { ok: false, reason: 'INVALID_INPUT', message };
      }
      throw error;
    }
  }

  async signInWithEmail(input: {
    email: string;
    password: string;
    headers: Headers;
  }): Promise<SignInProviderResult> {
    try {
      const response = await this.authInstance.api.signInEmail({
        body: {
          email: input.email,
          password: input.password,
        },
        headers: input.headers,
      });

      return {
        ok: true,
        user: {
          id: response.user.id,
          name: response.user.name,
          email: response.user.email,
          createdAt: new Date(response.user.createdAt),
        },
      };
    } catch (error) {
      if (error instanceof APIError) {
        if (error.statusCode === 429) {
          return { ok: false, reason: 'RATE_LIMITED', message: error.message };
        }
        if (error.statusCode === 401 || error.statusCode === 400 || error.statusCode === 403) {
          return { ok: false, reason: 'INVALID_CREDENTIALS', message: error.message };
        }
        return { ok: false, reason: 'UNKNOWN', message: error.message };
      }
      throw error;
    }
  }

  async signOutCurrent(headers: Headers): Promise<void> {
    await this.authInstance.api.signOut({ headers });
  }

  async revokeAllSessions(headers: Headers): Promise<void> {
    await this.authInstance.api.revokeSessions({ headers });
  }

  async getSession(headers: Headers): Promise<AuthSession | null> {
    const result = await this.authInstance.api.getSession({ headers });
    if (!result) {
      return null;
    }
    return {
      user: {
        id: result.user.id,
        name: result.user.name,
        email: result.user.email,
        createdAt: new Date(result.user.createdAt),
      },
      session: {
        id: result.session.id,
        expiresAt: new Date(result.session.expiresAt),
      },
    };
  }
}

export class PrismaPasswordResetRepository implements PasswordResetPort {
  async findUserByEmail(email: string): Promise<{ id: string; email: string; name: string } | null> {
    const rows = await prisma.$queryRaw<Array<{ id: string; email: string; name: string }>>`
      SELECT id, email, name
      FROM "user"
      WHERE LOWER(email) = LOWER(${email})
      LIMIT 1
    `;
    return rows[0] ?? null;
  }

  async storeResetTokenHash(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    const identifier = `${RESET_IDENTIFIER_PREFIX}${input.userId}`;
    await prisma.$transaction(async (tx) => {
      // One active reset link per user at a time; issuing a new one invalidates older unused ones.
      await tx.verification.deleteMany({
        where: { identifier },
      });
      await tx.verification.create({
        data: {
          id: crypto.randomUUID(),
          identifier,
          value: input.tokenHash,
          expiresAt: input.expiresAt,
        },
      });
    });
  }

  async consumeResetTokenAndSetPassword(input: {
    tokenHash: string;
    newPasswordHash: string;
    now: Date;
  }): Promise<{ ok: true; userId: string } | { ok: false; reason: 'INVALID_OR_EXPIRED' }> {
    return prisma.$transaction(async (tx) => {
      // Atomic delete-returning guarantees single-use consumption even under concurrent requests.
      const consumed = await tx.$queryRaw<Array<{ identifier: string }>>`
        DELETE FROM verification
        WHERE value = ${input.tokenHash}
          AND identifier LIKE ${`${RESET_IDENTIFIER_PREFIX}%`}
          AND expires_at > ${input.now}
        RETURNING identifier
      `;

      const row = consumed[0];
      if (!row) {
        return { ok: false, reason: 'INVALID_OR_EXPIRED' } as const;
      }

      const userId = row.identifier.slice(RESET_IDENTIFIER_PREFIX.length);
      const updated = await tx.account.updateMany({
        where: {
          userId,
          providerId: 'credential',
        },
        data: {
          password: input.newPasswordHash,
        },
      });

      if (updated.count === 0) {
        return { ok: false, reason: 'INVALID_OR_EXPIRED' } as const;
      }

      // §13.2: revoke all sessions after a password reset.
      await tx.session.deleteMany({
        where: { userId },
      });

      return { ok: true, userId } as const;
    });
  }
}

export class BetterAuthPasswordHasher implements PasswordHasherPort {
  async hash(password: string): Promise<string> {
    return hashPassword(password);
  }
}
