import type { PrismaClient } from '@prisma/client';
import type { RateLimitCheck, RateLimitPort } from '@/application/ports/auth';
import { prisma } from '@/infrastructure/db/prisma';

export class PostgresRateLimiter implements RateLimitPort {
  constructor(private readonly db: PrismaClient = prisma) {}

  async check(key: string, max: number, windowMs: number, now: Date): Promise<RateLimitCheck> {
    const cutoff = new Date(now.getTime() - windowMs);
    const existing = await this.db.billoRateLimit.findUnique({
      where: { key },
    });

    if (!existing || existing.windowStart <= cutoff) {
      return {
        allowed: true,
        remaining: max,
        resetAt: new Date(now.getTime() + windowMs),
      };
    }

    const remaining = Math.max(0, max - existing.count);
    return {
      allowed: existing.count < max,
      remaining,
      resetAt: new Date(existing.windowStart.getTime() + windowMs),
    };
  }

  async consume(key: string, max: number, windowMs: number, now: Date): Promise<RateLimitCheck> {
    const cutoff = new Date(now.getTime() - windowMs);
    const rows = await this.db.$queryRaw<Array<{ count: number; window_start: Date }>>`
      INSERT INTO billo_rate_limit ("key", window_start, count)
      VALUES (${key}, ${now}, 1)
      ON CONFLICT ("key") DO UPDATE SET
        count = CASE
          WHEN billo_rate_limit.window_start <= ${cutoff} THEN 1
          ELSE billo_rate_limit.count + 1
        END,
        window_start = CASE
          WHEN billo_rate_limit.window_start <= ${cutoff} THEN ${now}
          ELSE billo_rate_limit.window_start
        END
      RETURNING count, window_start
    `;

    const row = rows[0] ?? { count: 1, window_start: now };
    return {
      allowed: row.count <= max,
      remaining: Math.max(0, max - row.count),
      resetAt: new Date(row.window_start.getTime() + windowMs),
    };
  }

  async reset(key: string): Promise<void> {
    await this.db.billoRateLimit.deleteMany({
      where: { key },
    });
  }
}
