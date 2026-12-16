import fc from 'fast-check';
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

const NOW = new Date('2026-12-15T12:00:00Z');

describe('Batch 3 PostgreSQL Archive, Restore, Clear & Guard compliance (§6.9, DR-009, RC-49)', () => {
  afterAll(async () => {
    await disconnectPrismaAfterTests();
  });

  it('RC-01 & RC-03: Expenses, Ledger, Dashboard, and Analytics agree across active -> archive -> restore for unsettled & settled groups', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;

    // 1. Unsettled ₹1,000 expense -> archive -> nets 0 -> restore -> nets restored
    const e1 = await testRepos.expenses.createExpense({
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
    expect(e1.ok).toBe(true);

    const archived1 = await testRepos.expenses.archiveAllExpenses({
      groupId,
      actorUserId: owner.id,
      now: NOW,
      requestId: uuid(),
    });
    expect(archived1).toEqual({ ok: true, data: { archivedCount: 1, archivedSettlementCount: 0 } });
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 0, [bharat.id]: 0 });

    const expListArchived = await testRepos.expenses.listExpenses({
      groupId,
      actorUserId: owner.id,
      filter: {},
    });
    expect(expListArchived.ok && expListArchived.data.totalPaise).toBe(0);

    const restored1 = await testRepos.expenses.unarchiveAllExpenses({
      groupId,
      actorUserId: owner.id,
      requestId: uuid(),
    });
    expect(restored1).toEqual({ ok: true, data: { restoredCount: 1, restoredSettlementCount: 0 } });
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 50_000, [bharat.id]: -50_000 });

    // 2. Partial settlement ₹300 -> archive both together -> nets 0 -> restore single expense -> +₹500 / -₹500 (S stays archived) -> restore all -> +₹200 / -₹200
    const s1 = await testRepos.settlements.createSettlement({
      groupId,
      actorUserId: bharat.id,
      fromUserId: bharat.id,
      toUserId: owner.id,
      amountPaise: 30_000,
      settledOn: '2026-12-15',
      note: 'Partial',
      idempotencyKey: uuid(),
      confirmDuplicate: false,
      now: NOW,
      requestId: uuid(),
    });
    expect(s1.ok).toBe(true);

    const archived2 = await testRepos.expenses.archiveAllExpenses({
      groupId,
      actorUserId: owner.id,
      now: NOW,
      requestId: uuid(),
    });
    expect(archived2).toEqual({ ok: true, data: { archivedCount: 1, archivedSettlementCount: 1 } });
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 0, [bharat.id]: 0 });
    expect((await testRepos.ledger.getDashboardPosition(owner.id)).totalOwedToMePaise).toBe(0);
    const analyticsArchived = await testRepos.analytics.getAnalyticsReport({
      actorUserId: owner.id,
      criteria: { groupId },
    });
    expect(analyticsArchived.ok && analyticsArchived.data.totalSpendingPaise).toBe(0);

    // Single restore brings back E1 only (settlement remains archived per §6.9 / A-17)
    if (!e1.ok) return;
    const restoredSingle = await testRepos.expenses.unarchiveExpense({
      groupId,
      expenseId: e1.data.id,
      actorUserId: owner.id,
      requestId: uuid(),
    });
    expect(restoredSingle.ok).toBe(true);
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 50_000, [bharat.id]: -50_000 });

    // Restore all brings back the remaining archived settlement
    const restoredSettlementToo = await testRepos.expenses.unarchiveAllExpenses({
      groupId,
      actorUserId: owner.id,
      requestId: uuid(),
    });
    expect(restoredSettlementToo).toEqual({
      ok: true,
      data: { restoredCount: 0, restoredSettlementCount: 1 },
    });
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 20_000, [bharat.id]: -20_000 });

    // Expense history includes archive and restore events
    const history = await testRepos.expenses.getExpenseHistory({
      groupId,
      expenseId: e1.data.id,
      actorUserId: owner.id,
    });
    expect(history.ok).toBe(true);
    if (history.ok) {
      const actions = history.data.map((h) => h.action);
      expect(actions).toContain('EXPENSES_ARCHIVED');
      expect(actions).toContain('EXPENSES_RESTORED');
    }
  });

  it('RC-18: only group owner can clear expenses or reset orphaned settlements; members receive FORBIDDEN', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Owner', 'Member']);
    const member = members[1]!;

    const e = await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 40_000,
      expenseDate: '2026-12-15',
      category: 'OTHER',
      description: 'Tea',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(40_000, [owner.id, member.id]),
      requestId: uuid(),
    });
    expect(e.ok).toBe(true);
    if (!e.ok) return;

    await testRepos.settlements.createSettlement({
      groupId,
      actorUserId: member.id,
      fromUserId: member.id,
      toUserId: owner.id,
      amountPaise: 20_000,
      settledOn: '2026-12-15',
      note: null,
      idempotencyKey: uuid(),
      confirmDuplicate: false,
      now: NOW,
      requestId: uuid(),
    });

    // Active member refused on Clear all
    const memberClear = await testRepos.expenses.clearAllExpenses({
      groupId,
      actorUserId: member.id,
      expected: { activeExpenses: 1, liveSettlements: 1 },
      now: NOW,
      requestId: uuid(),
    });
    expect(memberClear).toMatchObject({ ok: false, code: 'FORBIDDEN' });

    // Delete E so only orphaned settlement remains; active member STILL refused on Reset settlements
    await testRepos.expenses.deleteExpense({
      groupId,
      expenseId: e.data.id,
      expectedVersion: 1,
      actorUserId: owner.id,
      now: NOW,
      requestId: uuid(),
    });

    const memberReset = await testRepos.expenses.clearAllExpenses({
      groupId,
      actorUserId: member.id,
      expected: { activeExpenses: 0, liveSettlements: 1 },
      now: NOW,
      requestId: uuid(),
    });
    expect(memberReset).toMatchObject({ ok: false, code: 'FORBIDDEN' });

    // Owner succeeds resetting orphaned settlement
    const ownerReset = await testRepos.expenses.clearAllExpenses({
      groupId,
      actorUserId: owner.id,
      expected: { activeExpenses: 0, liveSettlements: 1 },
      now: NOW,
      requestId: uuid(),
    });
    expect(ownerReset).toMatchObject({
      ok: true,
      data: { clearedCount: 0, voidedSettlementCount: 1 },
    });
  });

  it('RC-07: parallel archiveAll writes exactly one event; archived-former-member check blocks restore if balance reopened', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;

    const e = await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 80_000,
      expenseDate: '2026-12-15',
      category: 'GROCERIES',
      description: 'Groceries',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(80_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });
    expect(e.ok).toBe(true);
    if (!e.ok) return;

    const [a1, a2] = await Promise.all([
      testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      }),
      testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: bharat.id,
        now: NOW,
        requestId: uuid(),
      }),
    ]);
    expect([a1, a2].filter((r) => r.ok)).toHaveLength(1);
    expect([a1, a2].filter((r) => !r.ok)).toHaveLength(1);
    expect(
      await prisma.auditEvent.count({ where: { groupId, action: 'EXPENSES_ARCHIVED' } }),
    ).toBe(1);

    // Since archived expenses have net 0, Bharat can leave cleanly; then restoring the debt for Bharat is refused
    const left = await testRepos.groups.leaveGroup({
      groupId,
      actorUserId: bharat.id,
      requestId: uuid(),
      now: NOW,
    });
    expect(left.ok).toBe(true);

    const restoreOneBlocked = await testRepos.expenses.unarchiveExpense({
      groupId,
      expenseId: e.data.id,
      actorUserId: owner.id,
      requestId: uuid(),
    });
    expect(restoreOneBlocked).toMatchObject({ ok: false, code: 'FORMER_MEMBER_AFFECTED' });

    const restoreAllBlocked = await testRepos.expenses.unarchiveAllExpenses({
      groupId,
      actorUserId: owner.id,
      requestId: uuid(),
    });
    expect(restoreAllBlocked).toMatchObject({ ok: false, code: 'FORMER_MEMBER_AFFECTED' });
  });

  it('RC-03 & RC-49: DB settlement_guard and CHECK constraints reject tampered archive/delete pairs', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;

    const e = await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 50_000,
      expenseDate: '2026-12-15',
      category: 'OTHER',
      description: 'Item',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(50_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });
    expect(e.ok).toBe(true);
    const s = await testRepos.settlements.createSettlement({
      groupId,
      actorUserId: bharat.id,
      fromUserId: bharat.id,
      toUserId: owner.id,
      amountPaise: 25_000,
      settledOn: '2026-12-15',
      note: null,
      idempotencyKey: uuid(),
      confirmDuplicate: false,
      now: NOW,
      requestId: uuid(),
    });
    expect(s.ok).toBe(true);
    if (!e.ok || !s.ok) return;

    await testRepos.expenses.archiveAllExpenses({
      groupId,
      actorUserId: owner.id,
      now: NOW,
      requestId: uuid(),
    });

    // settlement_guard blocks changing amount on archived settlement and voiding while archived
    await expect(
      prisma.$executeRaw`UPDATE "settlement" SET "amount_paise" = 1 WHERE "id" = ${s.data.id}::uuid`,
    ).rejects.toThrow(/immutable/);

    await expect(
      prisma.$executeRaw`UPDATE "settlement" SET "voided_at" = now(), "voided_by" = ${owner.id} WHERE "id" = ${s.data.id}::uuid`,
    ).rejects.toThrow(/invalid void/);

    // RC-49: unpaired archived_at/archived_by and deleted_at/deleted_by rejected
    await expect(
      prisma.$executeRaw`UPDATE "expense" SET "archived_by" = NULL WHERE "id" = ${e.data.id}::uuid`,
    ).rejects.toThrow(/expense_archived_pair_check/);

    await expect(
      prisma.$executeRaw`UPDATE "expense" SET "deleted_at" = now() WHERE "id" = ${e.data.id}::uuid`,
    ).rejects.toThrow(/expense_deleted_pair_check/);

    await expect(
      prisma.$executeRaw`UPDATE "settlement" SET "archived_by" = NULL WHERE "id" = ${s.data.id}::uuid`,
    ).rejects.toThrow(/settlement_archive_pair_check/);
  });

  it('property (PostgreSQL): clearAll always ends with zero live nets when accepted, and writes nothing when refused', async () => {
    const scenarioArb = fc.record({
      archivedAmountPaise: fc.option(fc.integer({ min: 100, max: 50_000 }), { nil: null }),
      activeAmountsPaise: fc.array(fc.integer({ min: 100, max: 50_000 }), {
        minLength: 1,
        maxLength: 3,
      }),
      settleActiveFraction: fc.constantFrom(0, 0.5, 1),
    });

    await fc.assert(
      fc.asyncProperty(scenarioArb, async (scenario) => {
        const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
        const bharat = members[1]!;

        if (scenario.archivedAmountPaise !== null) {
          const ae = await testRepos.expenses.createExpense({
            groupId,
            actorUserId: owner.id,
            payerUserId: owner.id,
            amountPaise: scenario.archivedAmountPaise,
            expenseDate: '2026-12-15',
            category: 'OTHER',
            description: 'Arch',
            splitMethod: 'EQUAL',
            splits: buildEqualSplits(scenario.archivedAmountPaise, [owner.id, bharat.id]),
            requestId: uuid(),
          });
          expect(ae.ok).toBe(true);
          const ar = await testRepos.expenses.archiveAllExpenses({
            groupId,
            actorUserId: owner.id,
            now: NOW,
            requestId: uuid(),
          });
          expect(ar.ok).toBe(true);
        }

        let liveCount = 0;
        for (const amt of scenario.activeAmountsPaise) {
          const ex = await testRepos.expenses.createExpense({
            groupId,
            actorUserId: owner.id,
            payerUserId: owner.id,
            amountPaise: amt,
            expenseDate: '2026-12-15',
            category: 'FOOD_AND_DRINKS',
            description: 'Act',
            splitMethod: 'EQUAL',
            splits: buildEqualSplits(amt, [owner.id, bharat.id]),
            requestId: uuid(),
          });
          expect(ex.ok).toBe(true);
          liveCount++;
        }

        const netsBeforeSettle = await netsOf(groupId, owner.id);
        const owed = -(netsBeforeSettle[bharat.id] ?? 0);
        let settlementCount = 0;
        if (owed > 0 && scenario.settleActiveFraction > 0) {
          const payAmt =
            scenario.settleActiveFraction === 1 ? owed : Math.max(1, Math.floor(owed / 2));
          const st = await testRepos.settlements.createSettlement({
            groupId,
            actorUserId: bharat.id,
            fromUserId: bharat.id,
            toUserId: owner.id,
            amountPaise: payAmt,
            settledOn: '2026-12-15',
            note: null,
            idempotencyKey: uuid(),
            confirmDuplicate: false,
            now: NOW,
            requestId: uuid(),
          });
          expect(st.ok).toBe(true);
          settlementCount = 1;
        }

        const netsBeforeClear = await netsOf(groupId, owner.id);
        const res = await testRepos.expenses.clearAllExpenses({
          groupId,
          actorUserId: owner.id,
          expected: { activeExpenses: liveCount, liveSettlements: settlementCount },
          now: NOW,
          requestId: uuid(),
        });

        if (res.ok) {
          const netsAfterClear = await netsOf(groupId, owner.id);
          for (const net of Object.values(netsAfterClear)) {
            expect(net).toBe(0);
          }
        } else {
          expect(await netsOf(groupId, owner.id)).toEqual(netsBeforeClear);
        }
      }),
      { numRuns: 8 },
    );
  }, 30_000);
});
