import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '@/infrastructure/db/prisma';
import {
  buildEqualSplits,
  disconnectPrismaAfterTests,
  netsOf,
  seedGroupWithMembers,
  seedUser,
  testRepos,
  uuid,
} from './helpers';

describe('PostgreSQL concurrency locks, idempotency, audit trail, and Batch 1 server checks', () => {
  afterAll(async () => {
    await disconnectPrismaAfterTests();
  });

  it('INV-13 two-editor version race allows exactly one winner and writes one update audit row', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;

    const created = await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 100_000,
      expenseDate: '2026-12-15',
      category: 'FOOD_AND_DRINKS',
      description: 'Original',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const [editA, editB] = await Promise.all([
      testRepos.expenses.updateExpense({
        groupId,
        expenseId: created.data.id,
        expectedVersion: 1,
        actorUserId: owner.id,
        payerUserId: owner.id,
        amountPaise: 120_000,
        expenseDate: '2026-12-15',
        category: 'FOOD_AND_DRINKS',
        description: 'Edit A',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(120_000, [owner.id, bharat.id]),
        requestId: uuid(),
      }),
      testRepos.expenses.updateExpense({
        groupId,
        expenseId: created.data.id,
        expectedVersion: 1,
        actorUserId: bharat.id,
        payerUserId: owner.id,
        amountPaise: 80_000,
        expenseDate: '2026-12-15',
        category: 'FOOD_AND_DRINKS',
        description: 'Edit B',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(80_000, [owner.id, bharat.id]),
        requestId: uuid(),
      }),
    ]);

    const outcomes = [editA, editB];
    expect(outcomes.filter((r) => r.ok)).toHaveLength(1);
    const rejected = outcomes.filter((r) => !r.ok);
    expect(rejected).toHaveLength(1);
    if (rejected[0] && !rejected[0].ok) {
      expect(rejected[0].code).toBe('STALE_VERSION');
    }

    const updateAudits = await prisma.auditEvent.count({
      where: { groupId, action: 'EXPENSE_UPDATED' },
    });
    expect(updateAudits).toBe(1);
  });

  it('OD-5a two-settlement cap race allows only one ₹300 repayment on a ₹500 debt', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;
    const now = new Date('2026-12-15T12:00:00Z');

    const exp = await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 100_000,
      expenseDate: '2026-12-15',
      category: 'STAY',
      description: 'Hotel',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });
    expect(exp.ok).toBe(true);

    const [s1, s2] = await Promise.all([
      testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: owner.id,
        amountPaise: 30_000,
        settledOn: '2026-12-15',
        note: 'First',
        idempotencyKey: uuid(),
        confirmDuplicate: true,
        now,
        requestId: uuid(),
      }),
      testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: owner.id,
        amountPaise: 30_000,
        settledOn: '2026-12-15',
        note: 'Second',
        idempotencyKey: uuid(),
        confirmDuplicate: true,
        now,
        requestId: uuid(),
      }),
    ]);

    const outcomes = [s1, s2];
    expect(outcomes.filter((r) => r.ok)).toHaveLength(1);
    const failed = outcomes.filter((r) => !r.ok);
    expect(failed).toHaveLength(1);
    if (failed[0] && !failed[0].ok) {
      expect(failed[0].code).toBe('SETTLEMENT_EXCEEDS_BALANCE');
    }

    expect(await netsOf(groupId, owner.id)).toEqual({
      [owner.id]: 20_000,
      [bharat.id]: -20_000,
    });
    expect(await prisma.auditEvent.count({ where: { groupId, action: 'SETTLEMENT_CREATED' } })).toBe(1);
  });

  it('FR-SET-4 idempotent settlement replay returns original row and writes one audit row', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;
    const now = new Date('2026-12-15T12:00:00Z');
    const idemKey = uuid();

    await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 100_000,
      expenseDate: '2026-12-15',
      category: 'GROCERIES',
      description: 'Groceries',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });

    const first = await testRepos.settlements.createSettlement({
      groupId,
      actorUserId: bharat.id,
      fromUserId: bharat.id,
      toUserId: owner.id,
      amountPaise: 25_000,
      settledOn: '2026-12-15',
      note: 'UPI',
      idempotencyKey: idemKey,
      confirmDuplicate: false,
      now,
      requestId: uuid(),
    });
    expect(first.ok).toBe(true);

    const replay = await testRepos.settlements.createSettlement({
      groupId,
      actorUserId: bharat.id,
      fromUserId: bharat.id,
      toUserId: owner.id,
      amountPaise: 25_000,
      settledOn: '2026-12-15',
      note: 'UPI',
      idempotencyKey: idemKey,
      confirmDuplicate: false,
      now,
      requestId: uuid(),
    });
    expect(replay.ok).toBe(true);
    if (first.ok && replay.ok) {
      expect(first.data.replayed).toBe(false);
      expect(replay.data.replayed).toBe(true);
      expect(replay.data.id).toBe(first.data.id);
    }

    expect(await prisma.settlement.count({ where: { groupId } })).toBe(1);
    expect(await prisma.auditEvent.count({ where: { groupId, action: 'SETTLEMENT_CREATED' } })).toBe(1);
  });

  it('§12.5 single-use invitation race produces exactly one active membership', async () => {
    const { groupId, owner } = await seedGroupWithMembers(['Asha']);
    const friendB = await seedUser('FriendB');
    const friendC = await seedUser('FriendC');
    const now = new Date('2026-12-15T12:00:00Z');

    const rawToken = testRepos.tokenCrypto.generateOpaqueToken();
    const tokenHash = testRepos.tokenCrypto.sha256Hex(rawToken);
    const inv = await testRepos.invitations.createInvitation({
      groupId,
      actorUserId: owner.id,
      tokenHash,
      expiresAt: new Date(now.getTime() + 86_400_000),
      maxUses: 1,
      inviteeEmail: null,
      requestId: uuid(),
      now,
    });
    expect(inv.ok).toBe(true);

    const [accB, accC] = await Promise.all([
      testRepos.invitations.acceptInvitation({ tokenHash, actorUserId: friendB.id, requestId: uuid(), now }),
      testRepos.invitations.acceptInvitation({ tokenHash, actorUserId: friendC.id, requestId: uuid(), now }),
    ]);

    const outcomes = [accB, accC];
    expect(outcomes.filter((r) => r.ok)).toHaveLength(1);
    const exhausted = outcomes.filter((r) => !r.ok);
    expect(exhausted).toHaveLength(1);
    if (exhausted[0] && !exhausted[0].ok) {
      expect(exhausted[0].code).toBe('INVITATION_EXHAUSTED');
    }

    expect(await prisma.groupMember.count({ where: { groupId, status: 'ACTIVE' } })).toBe(2);
    expect(await prisma.auditEvent.count({ where: { groupId, action: 'MEMBER_JOINED' } })).toBe(1);
  });

  it('RC-02 step 2 & RC-04: rejects stale expected counts, clears settled active rows safely with archived history preserved', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;
    const now = new Date('2026-12-15T12:00:00Z');

    // E1 (₹1,000) settled by S1 (₹500) -> archived together
    const e1 = await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 100_000,
      expenseDate: '2026-12-15',
      category: 'STAY',
      description: 'Archived E1',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });
    expect(e1.ok).toBe(true);
    const s1 = await testRepos.settlements.createSettlement({
      groupId,
      actorUserId: bharat.id,
      fromUserId: bharat.id,
      toUserId: owner.id,
      amountPaise: 50_000,
      settledOn: '2026-12-15',
      note: 'Settle E1',
      idempotencyKey: uuid(),
      confirmDuplicate: false,
      now,
      requestId: uuid(),
    });
    expect(s1.ok).toBe(true);
    await testRepos.expenses.archiveAllExpenses({
      groupId,
      actorUserId: owner.id,
      now,
      requestId: uuid(),
    });

    // E2 (₹600) settled by S2 (₹300)
    const e2 = await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 60_000,
      expenseDate: '2026-12-15',
      category: 'FOOD_AND_DRINKS',
      description: 'Active E2',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(60_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });
    expect(e2.ok).toBe(true);

    const s2 = await testRepos.settlements.createSettlement({
      groupId,
      actorUserId: bharat.id,
      fromUserId: bharat.id,
      toUserId: owner.id,
      amountPaise: 30_000,
      settledOn: '2026-12-15',
      note: 'Settle E2',
      idempotencyKey: uuid(),
      confirmDuplicate: false,
      now,
      requestId: uuid(),
    });
    expect(s2.ok).toBe(true);

    const auditsBefore = await prisma.auditEvent.count({ where: { groupId } });

    // RC-04 wrong expected count
    const staleClear = await testRepos.expenses.clearAllExpenses({
      groupId,
      actorUserId: owner.id,
      expected: { activeExpenses: 99, liveSettlements: 1 },
      now,
      requestId: uuid(),
    });
    expect(staleClear).toMatchObject({ ok: false, code: 'STALE_VERSION' });
    expect(await prisma.auditEvent.count({ where: { groupId } })).toBe(auditsBefore);

    // RC-02 step 2: clears live E2 + voids live S2, preserves archived E1 + S1, nets stay 0
    const cleared = await testRepos.expenses.clearAllExpenses({
      groupId,
      actorUserId: owner.id,
      expected: { activeExpenses: 1, liveSettlements: 1 },
      now,
      requestId: uuid(),
    });
    expect(cleared).toMatchObject({
      ok: true,
      data: { clearedCount: 1, voidedSettlementCount: 1 },
    });
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 0, [bharat.id]: 0 });

    // Archived E1 + S1 remain restorable and return 0 nets
    const restored = await testRepos.expenses.unarchiveAllExpenses({
      groupId,
      actorUserId: owner.id,
      now,
      requestId: uuid(),
    });
    expect(restored).toMatchObject({
      ok: true,
      data: { restoredCount: 1, restoredSettlementCount: 1, voidedOrphanedSettlementCount: 0 },
    });
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 0, [bharat.id]: 0 });
  });
});
