import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '@/infrastructure/db/prisma';
import {
  buildEqualSplits,
  disconnectPrismaAfterTests,
  netsOf,
  seedGroupWithMembers,
  testRepos,
  uuid,
} from './helpers';

describe('Known failing DB-level review findings (Batches 3 & 4 target specs)', () => {
  afterAll(async () => {
    await disconnectPrismaAfterTests();
  });

  it.fails('F-01: archiving expenses removes them from ledger, dashboard, and analytics totals', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;
    const now = new Date('2026-12-15T12:00:00Z');

    await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 100_000,
      expenseDate: '2026-12-15',
      category: 'FOOD_AND_DRINKS',
      description: 'Archived dinner',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });

    await testRepos.expenses.archiveAllExpenses({ groupId, actorUserId: owner.id, now });

    const ledger = await testRepos.ledger.getGroupLedger(groupId, owner.id);
    expect(ledger.ok).toBe(true);
    if (ledger.ok) {
      expect(ledger.data.totalSpendingPaise).toBe(0);
    }
    expect(await netsOf(groupId, owner.id)).toEqual({
      [owner.id]: 0,
      [bharat.id]: 0,
    });

    const dash = await testRepos.ledger.getDashboardPosition(owner.id);
    expect(dash.totalOwedToMePaise).toBe(0);

    const analytics = await testRepos.analytics.getAnalyticsReport({
      actorUserId: owner.id,
      criteria: { groupId },
    });
    expect(analytics.ok).toBe(true);
    if (analytics.ok) {
      expect(analytics.data.totalSpendingPaise).toBe(0);
    }
  });

  it.fails('F-03: archiving a settled group also archives its settlements so they cannot be voided independently', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;
    const now = new Date('2026-12-15T12:00:00Z');

    await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 100_000,
      expenseDate: '2026-12-15',
      category: 'STAY',
      description: 'Trip',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });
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
      now,
      requestId: uuid(),
    });
    expect(set.ok).toBe(true);
    if (!set.ok) return;

    await testRepos.expenses.archiveAllExpenses({ groupId, actorUserId: owner.id, now });

    // Voiding a settlement archived alongside its expenses must be refused until restored (§6.7, §6.9)
    const voidRes = await testRepos.settlements.voidSettlement({
      groupId,
      settlementId: set.data.id,
      actorUserId: owner.id,
      voidReason: 'Should require restore first',
      now,
      requestId: uuid(),
    });
    expect(voidRes.ok).toBe(false);
  });

  it.fails('F-06: voiding a settlement involving a departed member is refused with FORMER_MEMBER_AFFECTED', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;
    const now = new Date('2026-12-15T12:00:00Z');

    await testRepos.expenses.createExpense({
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
      now,
      requestId: uuid(),
    });
    expect(set.ok).toBe(true);
    if (!set.ok) return;

    const left = await testRepos.groups.leaveGroup({
      groupId,
      actorUserId: bharat.id,
      requestId: uuid(),
      now,
    });
    expect(left.ok).toBe(true);

    const voidRes = await testRepos.settlements.voidSettlement({
      groupId,
      settlementId: set.data.id,
      actorUserId: owner.id,
      voidReason: 'Test void after leave',
      now,
      requestId: uuid(),
    });
    expect(voidRes).toMatchObject({ ok: false, code: 'FORMER_MEMBER_AFFECTED' });
  });

  it.fails('F-07: archiveAll and unarchiveAll write EXPENSES_ARCHIVED and EXPENSES_RESTORED audit events', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;
    const now = new Date('2026-12-15T12:00:00Z');

    await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 40_000,
      expenseDate: '2026-12-15',
      category: 'TRANSPORT',
      description: 'Cab',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(40_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });

    await testRepos.expenses.archiveAllExpenses({ groupId, actorUserId: owner.id, now });
    await testRepos.expenses.unarchiveAllExpenses({ groupId, actorUserId: owner.id });

    const expEvents = await prisma.auditEvent.findMany({
      where: {
        groupId,
        action: { in: ['EXPENSE_CREATED', 'EXPENSES_ARCHIVED', 'EXPENSES_RESTORED'] as never },
      },
    });
    expect(expEvents).toHaveLength(3);
  });

  it.fails('F-19: clearAll succeeds when a former member is at ₹0.00 net balance', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;
    const now = new Date('2026-12-15T12:00:00Z');

    await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 60_000,
      expenseDate: '2026-12-15',
      category: 'FOOD_AND_DRINKS',
      description: 'Settled pizza',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(60_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });
    await testRepos.settlements.createSettlement({
      groupId,
      actorUserId: bharat.id,
      fromUserId: bharat.id,
      toUserId: owner.id,
      amountPaise: 30_000,
      settledOn: '2026-12-15',
      note: null,
      idempotencyKey: uuid(),
      confirmDuplicate: false,
      now,
      requestId: uuid(),
    });
    await testRepos.groups.leaveGroup({ groupId, actorUserId: bharat.id, requestId: uuid(), now });

    const cleared = await testRepos.expenses.clearAllExpenses({
      groupId,
      actorUserId: owner.id,
      expected: { activeExpenses: 1, liveSettlements: 1 },
      now,
      requestId: uuid(),
    });
    expect(cleared.ok).toBe(true);
  });

  it.fails('F-20: editing or deleting an archived expense is refused until restored', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;
    const now = new Date('2026-12-15T12:00:00Z');

    const exp = await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 20_000,
      expenseDate: '2026-12-15',
      category: 'OTHER',
      description: 'Archived item',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(20_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });
    expect(exp.ok).toBe(true);
    if (!exp.ok) return;

    await testRepos.expenses.archiveAllExpenses({ groupId, actorUserId: owner.id, now });

    const updateRes = await testRepos.expenses.updateExpense({
      groupId,
      expenseId: exp.data.id,
      expectedVersion: 1,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 25_000,
      expenseDate: '2026-12-15',
      category: 'OTHER',
      description: 'Sneaky edit',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(25_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });
    expect(updateRes.ok).toBe(false);

    const deleteRes = await testRepos.expenses.deleteExpense({
      groupId,
      expenseId: exp.data.id,
      expectedVersion: 1,
      actorUserId: owner.id,
      now,
      requestId: uuid(),
    });
    expect(deleteRes.ok).toBe(false);
  });
});
