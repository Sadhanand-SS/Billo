import type { PrismaClient } from '@prisma/client';
import type { RegistrationGatePort } from '@/application/ports/auth';
import { deriveInvitationState } from '@/domain/invitations/invitation-state';
import { prisma } from '@/infrastructure/db/prisma';

const BOOTSTRAP_LOCK_KEY = 'billo:bootstrap:lock';
const BOOTSTRAP_LOCK_TTL_MS = 30_000;

export class PostgresRegistrationGate implements RegistrationGatePort {
  constructor(private readonly db: PrismaClient = prisma) {}

  async isValidInviteTokenHash(tokenHash: string, now: Date): Promise<boolean> {
    const inv = await this.db.invitation.findUnique({
      where: { tokenHash },
      select: {
        expiresAt: true,
        maxUses: true,
        useCount: true,
        revokedAt: true,
        group: { select: { archivedAt: true } },
      },
    });
    if (!inv || inv.group.archivedAt !== null) {
      return false;
    }
    return deriveInvitationState(inv, now) === 'OPEN';
  }

  async hasAnyUser(): Promise<boolean> {
    const first = await this.db.user.findFirst({ select: { id: true } });
    return first !== null;
  }

  async withBootstrapLock<T>(
    now: Date,
    fn: (isFirstUserLocked: boolean) => Promise<T>,
  ): Promise<T> {
    const staleBefore = new Date(now.getTime() - BOOTSTRAP_LOCK_TTL_MS);
    const claimed = await this.db.$queryRaw<Array<{ key: string }>>`
      INSERT INTO billo_rate_limit ("key", window_start, count)
      VALUES (${BOOTSTRAP_LOCK_KEY}, ${now}, 1)
      ON CONFLICT ("key") DO UPDATE
        SET window_start = ${now},
            count = 1
        WHERE billo_rate_limit.window_start < ${staleBefore}
      RETURNING "key"
    `;

    if (claimed.length === 0) {
      return fn(false);
    }

    try {
      const userCount = await this.db.user.count();
      return await fn(userCount === 0);
    } finally {
      await this.db.billoRateLimit.deleteMany({
        where: {
          key: BOOTSTRAP_LOCK_KEY,
          windowStart: now,
        },
      });
    }
  }
}
