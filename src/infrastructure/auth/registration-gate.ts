import type { PrismaClient } from '@prisma/client';
import type { InviteReservationResult, RegistrationGatePort } from '@/application/ports/auth';
import { deriveInvitationState } from '@/domain/invitations/invitation-state';
import { prisma } from '@/infrastructure/db/prisma';

const DEFAULT_BOOTSTRAP_LOCK_TIMEOUT_MS = 120_000;
const BOOTSTRAP_LOCK_MAX_WAIT_MS = 10_000;
const DEFAULT_BOOTSTRAP_WAIT_TIMEOUT_MS = 45_000;
const BOOTSTRAP_POLL_BASE_MS = 40;
const BOOTSTRAP_POLL_MAX_MS = 150;
export const INVITE_REGISTRATION_RESERVATION_TTL_MS = 15 * 60 * 1000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function inviteReservationPrefix(invitationId: string): string {
  return `invite-reg:${invitationId}:`;
}

export function inviteReservationLikePattern(invitationId: string): string {
  const escaped = inviteReservationPrefix(invitationId).replace(/[\\%_]/g, '\\$&');
  return `${escaped}%`;
}

export class PostgresRegistrationGate implements RegistrationGatePort {
  private readonly bootstrapLockTimeoutMs: number;
  private readonly bootstrapLockWaitMs: number;

  constructor(
    private readonly db: PrismaClient = prisma,
    options?: {
      bootstrapLockTimeoutMs?: number;
      bootstrapLockWaitMs?: number;
    },
  ) {
    this.bootstrapLockTimeoutMs =
      options?.bootstrapLockTimeoutMs ?? DEFAULT_BOOTSTRAP_LOCK_TIMEOUT_MS;
    this.bootstrapLockWaitMs =
      options?.bootstrapLockWaitMs ?? DEFAULT_BOOTSTRAP_WAIT_TIMEOUT_MS;
  }

  async isValidInviteTokenHash(tokenHash: string, now: Date): Promise<boolean> {
    const inv = await this.db.invitation.findUnique({
      where: { tokenHash },
      select: {
        id: true,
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
    if (deriveInvitationState(inv, now) !== 'OPEN') {
      return false;
    }

    const keyPattern = inviteReservationLikePattern(inv.id);
    const staleBefore = new Date(now.getTime() - INVITE_REGISTRATION_RESERVATION_TTL_MS);
    const rows = await this.db.$queryRaw<Array<{ cnt: number }>>`
      SELECT COUNT(*)::int AS cnt
      FROM billo_rate_limit
      WHERE "key" LIKE ${keyPattern} ESCAPE '\'
        AND window_start > ${staleBefore}
    `;
    const activeReservations = rows[0]?.cnt ?? 0;
    return activeReservations < inv.maxUses - inv.useCount;
  }

  async reserveInviteSlot(
    tokenHash: string,
    reservationId: string,
    now: Date,
  ): Promise<InviteReservationResult> {
    return this.db.$transaction(async (tx) => {
      const invHead = await tx.invitation.findUnique({
        where: { tokenHash },
        select: { id: true, groupId: true },
      });
      if (!invHead) {
        return { allowed: false };
      }

      // Lock expense_group before invitation (matches accept/revoke/archive lock order)
      const lockedGroups = await tx.$queryRaw<Array<{ archived_at: Date | null }>>`
        SELECT archived_at
        FROM expense_group
        WHERE id = ${invHead.groupId}::uuid
        FOR UPDATE
      `;
      const group = lockedGroups[0];
      if (!group || group.archived_at !== null) {
        return { allowed: false };
      }

      const lockedInvRows = await tx.$queryRaw<
        Array<{
          id: string;
          expires_at: Date;
          max_uses: number;
          use_count: number;
          revoked_at: Date | null;
        }>
      >`
        SELECT id, expires_at, max_uses, use_count, revoked_at
        FROM invitation
        WHERE id = ${invHead.id}::uuid
        FOR UPDATE
      `;
      const inv = lockedInvRows[0];
      if (!inv) {
        return { allowed: false };
      }
      if (
        deriveInvitationState(
          {
            expiresAt: inv.expires_at,
            maxUses: inv.max_uses,
            useCount: inv.use_count,
            revokedAt: inv.revoked_at,
          },
          now,
        ) !== 'OPEN'
      ) {
        return { allowed: false };
      }

      const prefix = inviteReservationPrefix(inv.id);
      const keyPattern = inviteReservationLikePattern(inv.id);
      const staleBefore = new Date(now.getTime() - INVITE_REGISTRATION_RESERVATION_TTL_MS);

      await tx.$executeRaw`
        DELETE FROM billo_rate_limit
        WHERE "key" LIKE ${keyPattern} ESCAPE '\'
          AND window_start <= ${staleBefore}
      `;

      const activeRows = await tx.$queryRaw<Array<{ cnt: number }>>`
        SELECT COUNT(*)::int AS cnt
        FROM billo_rate_limit
        WHERE "key" LIKE ${keyPattern} ESCAPE '\'
          AND window_start > ${staleBefore}
      `;
      const activeReservations = activeRows[0]?.cnt ?? 0;
      const remainingUses = inv.max_uses - inv.use_count;
      if (activeReservations >= remainingUses) {
        return { allowed: false };
      }

      await tx.billoRateLimit.create({
        data: {
          key: `${prefix}${reservationId}`,
          windowStart: now,
          count: 1,
        },
      });

      return { allowed: true, reservationId, invitationId: inv.id };
    });
  }

  async releaseInviteSlot(invitationId: string, reservationId: string): Promise<void> {
    await this.db.billoRateLimit.deleteMany({
      where: { key: `invite-reg:${invitationId}:${reservationId}` },
    });
  }

  async bindInviteSlotToUser(
    invitationId: string,
    reservationId: string,
    userId: string,
  ): Promise<void> {
    const pendingKey = `invite-reg:${invitationId}:${reservationId}`;
    const userKey = `invite-reg:${invitationId}:user:${userId}`;
    await this.db.$transaction(async (tx) => {
      const existing = await tx.billoRateLimit.findUnique({
        where: { key: pendingKey },
        select: { windowStart: true },
      });
      if (!existing) {
        return;
      }
      await tx.billoRateLimit.deleteMany({
        where: { key: { in: [pendingKey, userKey] } },
      });
      await tx.billoRateLimit.create({
        data: {
          key: userKey,
          windowStart: existing.windowStart,
          count: 1,
        },
      });
    });
  }

  async hasAnyUser(): Promise<boolean> {
    const first = await this.db.user.findFirst({ select: { id: true } });
    return first !== null;
  }

  /**
   * Acquires a PostgreSQL transaction-level advisory lock via non-blocking `pg_try_advisory_xact_lock`
   * with bounded backoff OUTSIDE transactions. Only the active winner holds a pool connection while
   * creating the first user, preventing pool exhaustion/starvation across concurrent callers.
   */
  async withBootstrapLock<T>(fn: (isFirstUserLocked: boolean) => Promise<T>): Promise<T> {
    const deadline = Date.now() + this.bootstrapLockWaitMs;
    let attempt = 0;

    while (true) {
      let acquired = false;
      let callbackResult: T | undefined;

      await this.db.$transaction(
        async (tx) => {
          const rows = await tx.$queryRaw<Array<{ acquired: boolean }>>`
            SELECT pg_try_advisory_xact_lock(hashtext('billo:bootstrap:lock')) AS acquired
          `;
          if (!rows[0]?.acquired) {
            return;
          }
          acquired = true;
          const userCount = await tx.user.count();
          callbackResult = await fn(userCount === 0);
          // Assert transaction stayed active through Better Auth's separate pooled DB calls.
          await tx.$executeRaw`SELECT 1`;
        },
        { maxWait: BOOTSTRAP_LOCK_MAX_WAIT_MS, timeout: this.bootstrapLockTimeoutMs },
      );

      if (acquired) {
        return callbackResult as T;
      }

      if (await this.hasAnyUser()) {
        return fn(false);
      }

      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) {
        return fn(false);
      }

      attempt += 1;
      const backoff = Math.min(BOOTSTRAP_POLL_MAX_MS, BOOTSTRAP_POLL_BASE_MS * attempt);
      const jitter = Math.floor(Math.random() * 20);
      await sleep(Math.min(remainingMs, backoff + jitter));
    }
  }
}
