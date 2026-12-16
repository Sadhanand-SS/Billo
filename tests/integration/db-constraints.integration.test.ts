import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '@/infrastructure/db/prisma';
import {
  buildEqualSplits,
  disconnectPrismaAfterTests,
  seedGroupWithMembers,
  seedUser,
  testRepos,
  uuid,
} from './helpers';

describe('PostgreSQL constraints, composite FKs, and triggers (§12.13, §14.3)', () => {
  afterAll(async () => {
    await disconnectPrismaAfterTests();
  });

  it('INV-2 deferred trigger rejects mismatched splits at COMMIT and allows matching splits', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;

    // Mismatched sum (500 + 499 != 1000) must reject at COMMIT
    await expect(
      prisma.$transaction(async (tx) => {
        const expId = uuid();
        await tx.$executeRaw`
          INSERT INTO "expense" ("id", "group_id", "payer_user_id", "amount_paise", "expense_date", "category", "description", "split_method", "created_by", "updated_at")
          VALUES (${expId}::uuid, ${groupId}::uuid, ${owner.id}, 1000, '2026-12-15'::date, 'FOOD_AND_DRINKS', 'Lunch', 'EXACT', ${owner.id}, now())
        `;
        await tx.$executeRaw`
          INSERT INTO "expense_split" ("expense_id", "group_id", "user_id", "share_paise", "input_paise")
          VALUES (${expId}::uuid, ${groupId}::uuid, ${owner.id}, 500, 500),
                 (${expId}::uuid, ${groupId}::uuid, ${bharat.id}, 499, 499)
        `;
      }),
    ).rejects.toThrow(/INV-2 violated/);

    // Matching sum commits cleanly
    await expect(
      prisma.$transaction(async (tx) => {
        const expId = uuid();
        await tx.$executeRaw`
          INSERT INTO "expense" ("id", "group_id", "payer_user_id", "amount_paise", "expense_date", "category", "description", "split_method", "created_by", "updated_at")
          VALUES (${expId}::uuid, ${groupId}::uuid, ${owner.id}, 1000, '2026-12-15'::date, 'FOOD_AND_DRINKS', 'Lunch', 'EXACT', ${owner.id}, now())
        `;
        await tx.$executeRaw`
          INSERT INTO "expense_split" ("expense_id", "group_id", "user_id", "share_paise", "input_paise")
          VALUES (${expId}::uuid, ${groupId}::uuid, ${owner.id}, 600, 600),
                 (${expId}::uuid, ${groupId}::uuid, ${bharat.id}, 400, 400)
        `;
      }),
    ).resolves.toBeUndefined();
  });

  it('INV-9 audit_event append-only trigger blocks raw UPDATE and DELETE', async () => {
    const { groupId } = await seedGroupWithMembers(['Asha']);
    const audit = await prisma.auditEvent.findFirst({ where: { groupId } });
    expect(audit).toBeTruthy();

    await expect(
      prisma.$executeRaw`UPDATE "audit_event" SET "request_id" = 'tampered' WHERE "id" = ${audit!.id}`,
    ).rejects.toThrow(/not allowed/i);

    await expect(
      prisma.$executeRaw`DELETE FROM "audit_event" WHERE "id" = ${audit!.id}`,
    ).rejects.toThrow(/not allowed/i);
  });

  it('INV-8 settlement_guard trigger blocks DELETE, amount mutation, and double void', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;

    const exp = await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 100_000,
      expenseDate: '2026-12-15',
      category: 'FOOD_AND_DRINKS',
      description: 'Dinner',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });
    expect(exp.ok).toBe(true);

    const set = await testRepos.settlements.createSettlement({
      groupId,
      actorUserId: bharat.id,
      fromUserId: bharat.id,
      toUserId: owner.id,
      amountPaise: 50_000,
      settledOn: '2026-12-15',
      note: null,
      idempotencyKey: uuid(),
      confirmDuplicate: false,
      now: new Date('2026-12-15T12:00:00Z'),
      requestId: uuid(),
    });
    expect(set.ok).toBe(true);
    if (!set.ok) return;

    await expect(
      prisma.$executeRaw`DELETE FROM "settlement" WHERE "id" = ${set.data.id}::uuid`,
    ).rejects.toThrow(/settlements cannot be deleted/);

    await expect(
      prisma.$executeRaw`UPDATE "settlement" SET "amount_paise" = 1 WHERE "id" = ${set.data.id}::uuid`,
    ).rejects.toThrow(/immutable/);

    // Valid one-time void succeeds, subsequent update fails
    const voided = await testRepos.settlements.voidSettlement({
      groupId,
      settlementId: set.data.id,
      actorUserId: bharat.id,
      voidReason: 'Mistake',
      now: new Date('2026-12-15T13:00:00Z'),
      requestId: uuid(),
    });
    expect(voided.ok).toBe(true);

    await expect(
      prisma.$executeRaw`UPDATE "settlement" SET "void_reason" = 'Edited later' WHERE "id" = ${set.data.id}::uuid`,
    ).rejects.toThrow(/immutable/);
  });

  it('enforces CHECK constraints, composite member FKs, and single active owner index', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;
    const outsider = await seedUser('Outsider');

    // expense_amount_paise_check (0 and > 100,000,000)
    await expect(
      prisma.$executeRaw`
        INSERT INTO "expense" ("id", "group_id", "payer_user_id", "amount_paise", "expense_date", "category", "description", "split_method", "created_by", "updated_at")
        VALUES (${uuid()}::uuid, ${groupId}::uuid, ${owner.id}, 0, '2026-12-15'::date, 'OTHER', 'Zero', 'EQUAL', ${owner.id}, now())
      `,
    ).rejects.toThrow(/expense_amount_paise_check/);

    await expect(
      prisma.$executeRaw`
        INSERT INTO "expense" ("id", "group_id", "payer_user_id", "amount_paise", "expense_date", "category", "description", "split_method", "created_by", "updated_at")
        VALUES (${uuid()}::uuid, ${groupId}::uuid, ${owner.id}, 100000001, '2026-12-15'::date, 'OTHER', 'Too big', 'EQUAL', ${owner.id}, now())
      `,
    ).rejects.toThrow(/expense_amount_paise_check/);

    // composite FK blocks outsider as payer
    await expect(
      prisma.$executeRaw`
        INSERT INTO "expense" ("id", "group_id", "payer_user_id", "amount_paise", "expense_date", "category", "description", "split_method", "created_by", "updated_at")
        VALUES (${uuid()}::uuid, ${groupId}::uuid, ${outsider.id}, 100, '2026-12-15'::date, 'OTHER', 'Outsider', 'EQUAL', ${owner.id}, now())
      `,
    ).rejects.toThrow(/expense_group_id_payer_user_id_fkey/);

    // settlement CHECK constraints (same party, invalid amount)
    await expect(
      prisma.$executeRaw`
        INSERT INTO "settlement" ("id", "group_id", "from_user_id", "to_user_id", "amount_paise", "settled_on", "idempotency_key", "created_by")
        VALUES (${uuid()}::uuid, ${groupId}::uuid, ${owner.id}, ${owner.id}, 100, '2026-12-15'::date, ${uuid()}::uuid, ${owner.id})
      `,
    ).rejects.toThrow(/settlement_different_parties_check/);

    await expect(
      prisma.$executeRaw`
        INSERT INTO "settlement" ("id", "group_id", "from_user_id", "to_user_id", "amount_paise", "settled_on", "idempotency_key", "created_by")
        VALUES (${uuid()}::uuid, ${groupId}::uuid, ${bharat.id}, ${owner.id}, 0, '2026-12-15'::date, ${uuid()}::uuid, ${bharat.id})
      `,
    ).rejects.toThrow(/settlement_amount_paise_check/);

    // Partial unique index forbids two active OWNER rows
    await expect(
      prisma.$executeRaw`
        UPDATE "group_member" SET "role" = 'OWNER' WHERE "group_id" = ${groupId}::uuid AND "user_id" = ${bharat.id}
      `,
    ).rejects.toThrow(/23505|already exists/);

    // group_member CHECK rejects ACTIVE row with non-null left_at
    await expect(
      prisma.$executeRaw`
        UPDATE "group_member" SET "left_at" = now() WHERE "group_id" = ${groupId}::uuid AND "user_id" = ${bharat.id}
      `,
    ).rejects.toThrow(/group_member_active_left_at_check/);

    // invitation_max_uses_check rejects max_uses > 10
    await expect(
      prisma.$executeRaw`
        INSERT INTO "invitation" ("id", "group_id", "token_hash", "created_by", "expires_at", "max_uses")
        VALUES (${uuid()}::uuid, ${groupId}::uuid, ${'a'.repeat(64)}, ${owner.id}, now() + interval '1 day', 11)
      `,
    ).rejects.toThrow(/invitation_max_uses_check/);
  });
});
