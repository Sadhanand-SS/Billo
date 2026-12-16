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
      now: NOW,
      requestId: uuid(),
    });
    expect(restored1).toEqual({
      ok: true,
      data: { restoredCount: 1, restoredSettlementCount: 0, voidedOrphanedSettlementCount: 0 },
    });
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
      now: NOW,
      requestId: uuid(),
    });
    expect(restoredSettlementToo).toEqual({
      ok: true,
      data: { restoredCount: 0, restoredSettlementCount: 1, voidedOrphanedSettlementCount: 0 },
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
      now: NOW,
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

  it('prevents orphaned archived settlements from re-entering active balances across individual restore, S2, Clear All, and Restore All', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;

    // 1. Create E1 (₹1,000 equal -> Asha +₹500, Bharat -₹500)
    const e1 = await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 100_000,
      expenseDate: '2026-12-15',
      category: 'FOOD_AND_DRINKS',
      description: 'E1 Dinner',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });
    if (!e1.ok) throw new Error('e1 failed');
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 50_000, [bharat.id]: -50_000 });

    // 2. Create S1 (Bharat -> Asha ₹500) -> nets return to ₹0
    const s1 = await testRepos.settlements.createSettlement({
      groupId,
      actorUserId: bharat.id,
      fromUserId: bharat.id,
      toUserId: owner.id,
      amountPaise: 50_000,
      settledOn: '2026-12-15',
      note: 'S1 original',
      idempotencyKey: uuid(),
      confirmDuplicate: false,
      now: NOW,
      requestId: uuid(),
    });
    if (!s1.ok) throw new Error('s1 failed');
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 0, [bharat.id]: 0 });

    // 3. Archive all (archives E1 and S1 together)
    const arch = await testRepos.expenses.archiveAllExpenses({
      groupId,
      actorUserId: owner.id,
      now: NOW,
      requestId: uuid(),
    });
    expect(arch).toEqual({ ok: true, data: { archivedCount: 1, archivedSettlementCount: 1 } });
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 0, [bharat.id]: 0 });

    // 4. Individually restore E1, leaving S1 archived -> nets +₹500 / -₹500
    const restoreOne = await testRepos.expenses.unarchiveExpense({
      groupId,
      expenseId: e1.data.id,
      actorUserId: owner.id,
      requestId: uuid(),
    });
    expect(restoreOne.ok).toBe(true);
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 50_000, [bharat.id]: -50_000 });

    // 5. Create new settlement S2 against E1 -> nets return to ₹0 while S1 stays archived
    const s2 = await testRepos.settlements.createSettlement({
      groupId,
      actorUserId: bharat.id,
      fromUserId: bharat.id,
      toUserId: owner.id,
      amountPaise: 50_000,
      settledOn: '2026-12-15',
      note: 'S2 replacement',
      idempotencyKey: uuid(),
      confirmDuplicate: false,
      now: NOW,
      requestId: uuid(),
    });
    if (!s2.ok) throw new Error('s2 failed');
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 0, [bharat.id]: 0 });

    // 6. Clear All must explicitly account for archived settlement S1 even with 0 archived expenses
    const clearRefused = await testRepos.expenses.clearAllExpenses({
      groupId,
      actorUserId: owner.id,
      expected: { activeExpenses: 1, liveSettlements: 1 },
      now: NOW,
      requestId: uuid(),
    });
    expect(clearRefused).toMatchObject({ ok: false, code: 'VALIDATION_FAILED' });
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 0, [bharat.id]: 0 });
    const e1RowAfterRefusal = await prisma.expense.findUnique({ where: { id: e1.data.id } });
    const s2RowAfterRefusal = await prisma.settlement.findUnique({ where: { id: s2.data.id } });
    expect(e1RowAfterRefusal?.deletedAt).toBeNull();
    expect(s2RowAfterRefusal?.voidedAt).toBeNull();

    // 7. Restore All detects S1 is orphaned (E1 already settled by S2) and safely voids S1
    const restoreAll = await testRepos.expenses.unarchiveAllExpenses({
      groupId,
      actorUserId: owner.id,
      now: NOW,
      requestId: uuid(),
    });
    expect(restoreAll).toEqual({
      ok: true,
      data: {
        restoredCount: 0,
        restoredSettlementCount: 0,
        voidedOrphanedSettlementCount: 1,
      },
    });
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 0, [bharat.id]: 0 });

    // Verify S1 history preserves void metadata and SETTLEMENT_VOIDED audit record
    const s1Row = await prisma.settlement.findUnique({ where: { id: s1.data.id } });
    expect(s1Row?.archivedAt).toBeNull();
    expect(s1Row?.voidedAt).not.toBeNull();
    expect(s1Row?.voidReason).toContain('Voided automatically on restore');

    const settlementsView = await testRepos.settlements.listSettlements(groupId, owner.id);
    expect(settlementsView.ok).toBe(true);
    if (settlementsView.ok) {
      const s1Entry = settlementsView.data.find((item) => item.id === s1.data.id);
      const s2Entry = settlementsView.data.find((item) => item.id === s2.data.id);
      expect(s1Entry?.voidedAt).not.toBeNull();
      expect(s2Entry?.voidedAt).toBeNull();
    }

    const audits = await prisma.auditEvent.findMany({
      where: { groupId, entityId: s1.data.id, action: 'SETTLEMENT_VOIDED' },
    });
    expect(audits).toHaveLength(1);

    // Repeating Restore All is safely refused with nothing left archived
    const repeatRestore = await testRepos.expenses.unarchiveAllExpenses({
      groupId,
      actorUserId: owner.id,
      now: NOW,
      requestId: uuid(),
    });
    expect(repeatRestore).toMatchObject({ ok: false, code: 'VALIDATION_FAILED' });
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 0, [bharat.id]: 0 });

    // Clear All succeeds cleanly once S1 orphan is resolved
    const clearOk = await testRepos.expenses.clearAllExpenses({
      groupId,
      actorUserId: owner.id,
      expected: { activeExpenses: 1, liveSettlements: 1 },
      now: NOW,
      requestId: uuid(),
    });
    expect(clearOk).toMatchObject({
      ok: true,
      data: { clearedCount: 1, voidedSettlementCount: 1 },
    });
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 0, [bharat.id]: 0 });

    // Repeating Clear All fails cleanly without side effects
    const repeatClear = await testRepos.expenses.clearAllExpenses({
      groupId,
      actorUserId: owner.id,
      expected: { activeExpenses: 0, liveSettlements: 0 },
      now: NOW,
      requestId: uuid(),
    });
    expect(repeatClear).toMatchObject({ ok: false, code: 'VALIDATION_FAILED' });
  });

  it('handles individual restore + Clear All, deleted E1 orphaned settlements, and multi-expense partial context', async () => {
    // Subcase A: Individual restore E1 -> Clear All refused -> Restore All recovers S1 against live unpaid E1 -> Clear All succeeds
    {
      const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
      const bharat = members[1]!;
      const e1 = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: owner.id,
        payerUserId: owner.id,
        amountPaise: 100_000,
        expenseDate: '2026-12-15',
        category: 'OTHER',
        description: 'Live backed',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
        requestId: uuid(),
      });
      if (!e1.ok) throw new Error('e1');
      await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: owner.id,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        note: null,
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });
      await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      await testRepos.expenses.unarchiveExpense({
        groupId,
        expenseId: e1.data.id,
        actorUserId: owner.id,
        requestId: uuid(),
      });

      const clearBlocked = await testRepos.expenses.clearAllExpenses({
        groupId,
        actorUserId: owner.id,
        expected: { activeExpenses: 1, liveSettlements: 0 },
        now: NOW,
        requestId: uuid(),
      });
      expect(clearBlocked).toMatchObject({ ok: false, code: 'VALIDATION_FAILED' });

      const restoredS1 = await testRepos.expenses.unarchiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      expect(restoredS1).toEqual({
        ok: true,
        data: { restoredCount: 0, restoredSettlementCount: 1, voidedOrphanedSettlementCount: 0 },
      });
      expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 0, [bharat.id]: 0 });
    }

    // Subcase B: Deleted E1 leaves S1 orphaned (0 live, 0 archived expenses) -> Reset refused & Restore All voids S1
    {
      const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
      const bharat = members[1]!;
      const e1 = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: owner.id,
        payerUserId: owner.id,
        amountPaise: 100_000,
        expenseDate: '2026-12-15',
        category: 'OTHER',
        description: 'To delete',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
        requestId: uuid(),
      });
      if (!e1.ok) throw new Error('e1');
      const s1 = await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: owner.id,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        note: null,
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });
      if (!s1.ok) throw new Error('s1');
      await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      await testRepos.expenses.unarchiveExpense({
        groupId,
        expenseId: e1.data.id,
        actorUserId: owner.id,
        requestId: uuid(),
      });
      const del = await testRepos.expenses.deleteExpense({
        groupId,
        expenseId: e1.data.id,
        expectedVersion: 3,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      expect(del.ok).toBe(true);
      expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 0, [bharat.id]: 0 });

      // Concurrent Restore All: one voids S1 cleanly, one fails VALIDATION_FAILED; nets stay ₹0
      const [r1, r2] = await Promise.all([
        testRepos.expenses.unarchiveAllExpenses({
          groupId,
          actorUserId: owner.id,
          now: NOW,
          requestId: uuid(),
        }),
        testRepos.expenses.unarchiveAllExpenses({
          groupId,
          actorUserId: owner.id,
          now: NOW,
          requestId: uuid(),
        }),
      ]);
      const successes = [r1, r2].filter((r) => r.ok);
      const failures = [r1, r2].filter((r) => !r.ok);
      expect(successes).toHaveLength(1);
      expect(failures).toHaveLength(1);
      expect(successes[0]).toEqual({
        ok: true,
        data: {
          restoredCount: 0,
          restoredSettlementCount: 0,
          voidedOrphanedSettlementCount: 1,
        },
      });
      expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 0, [bharat.id]: 0 });
      const voidAudits = await prisma.auditEvent.findMany({
        where: { groupId, entityId: s1.data.id, action: 'SETTLEMENT_VOIDED' },
      });
      expect(voidAudits).toHaveLength(1);
    }

    // Subcase C: Multi-expense archive (E1 + E2 + S_full), restore E1 + settle E1 -> Clear refused, Restore All keeps E2 debt intact and voids S_full
    {
      const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
      const bharat = members[1]!;
      const e1 = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: owner.id,
        payerUserId: owner.id,
        amountPaise: 100_000,
        expenseDate: '2026-12-15',
        category: 'OTHER',
        description: 'E1',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
        requestId: uuid(),
      });
      const e2 = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: owner.id,
        payerUserId: owner.id,
        amountPaise: 100_000,
        expenseDate: '2026-12-15',
        category: 'OTHER',
        description: 'E2',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
        requestId: uuid(),
      });
      if (!e1.ok || !e2.ok) throw new Error('expenses');
      await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: owner.id,
        amountPaise: 100_000,
        settledOn: '2026-12-15',
        note: 'Full S_full',
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });
      await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      await testRepos.expenses.unarchiveExpense({
        groupId,
        expenseId: e1.data.id,
        actorUserId: owner.id,
        requestId: uuid(),
      });
      await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: owner.id,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        note: 'S2 for E1',
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });

      // Archived E2 (₹500) cannot back archived S_full (₹1,000), so Clear All is refused
      const clearBlocked = await testRepos.expenses.clearAllExpenses({
        groupId,
        actorUserId: owner.id,
        expected: { activeExpenses: 1, liveSettlements: 1 },
        now: NOW,
        requestId: uuid(),
      });
      expect(clearBlocked).toMatchObject({ ok: false, code: 'VALIDATION_FAILED' });

      // Restore All restores E2 and voids over-sized S_full -> remaining debt is exactly E2 (+₹500 / -₹500)
      const restoreRes = await testRepos.expenses.unarchiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      expect(restoreRes).toEqual({
        ok: true,
        data: {
          restoredCount: 1,
          restoredSettlementCount: 0,
          voidedOrphanedSettlementCount: 1,
        },
      });
      expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 50_000, [bharat.id]: -50_000 });
    }

    // Subcase D: Reset-settlements blocked when active=0, archivedExpenses=0, archivedSettlements=1, liveSettlements=1; concurrent Clear All safe once resolved
    {
      const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
      const bharat = members[1]!;
      const e1 = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: owner.id,
        payerUserId: owner.id,
        amountPaise: 100_000,
        expenseDate: '2026-12-15',
        category: 'OTHER',
        description: 'E1 reset test',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
        requestId: uuid(),
      });
      if (!e1.ok) throw new Error('e1');
      await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: owner.id,
        amountPaise: 25_000,
        settledOn: '2026-12-15',
        note: 'S_archived',
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });
      await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      await testRepos.expenses.unarchiveExpense({
        groupId,
        expenseId: e1.data.id,
        actorUserId: owner.id,
        requestId: uuid(),
      });
      await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: owner.id,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        note: 'S_live',
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });
      const del2 = await testRepos.expenses.deleteExpense({
        groupId,
        expenseId: e1.data.id,
        expectedVersion: 3,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      expect(del2.ok).toBe(true);

      // active=0, archivedExpenses=0, archivedSettlements=1, liveSettlements=1 -> Reset refused!
      const resetBlocked = await testRepos.expenses.clearAllExpenses({
        groupId,
        actorUserId: owner.id,
        expected: { activeExpenses: 0, liveSettlements: 1 },
        now: NOW,
        requestId: uuid(),
      });
      expect(resetBlocked).toMatchObject({ ok: false, code: 'VALIDATION_FAILED' });

      // Restore All voids orphaned S_archived cleanly
      const restoreRes = await testRepos.expenses.unarchiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      expect(restoreRes).toEqual({
        ok: true,
        data: { restoredCount: 0, restoredSettlementCount: 0, voidedOrphanedSettlementCount: 1 },
      });

      // Concurrent Reset Settlements via Clear All: 1 succeeds, 1 rejects cleanly, nets return to ₹0
      const [c1, c2] = await Promise.all([
        testRepos.expenses.clearAllExpenses({
          groupId,
          actorUserId: owner.id,
          expected: { activeExpenses: 0, liveSettlements: 1 },
          now: NOW,
          requestId: uuid(),
        }),
        testRepos.expenses.clearAllExpenses({
          groupId,
          actorUserId: owner.id,
          expected: { activeExpenses: 0, liveSettlements: 1 },
          now: NOW,
          requestId: uuid(),
        }),
      ]);
      expect([c1, c2].filter((r) => r.ok)).toHaveLength(1);
      expect([c1, c2].filter((r) => !r.ok)).toHaveLength(1);
      expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 0, [bharat.id]: 0 });
    }
  });

  it('voids S1 conservatively on Restore All when E1 is deleted, settled, or edited and unrelated E3 recreates debt', async () => {
    // Variant 1: Archive E1 + S1 -> Restore E1 -> Delete E1 -> Create unrelated E3 -> Restore All voids S1 cleanly
    {
      const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
      const bharat = members[1]!;

      const e1 = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: owner.id,
        payerUserId: owner.id,
        amountPaise: 100_000,
        expenseDate: '2026-12-15',
        category: 'FOOD_AND_DRINKS',
        description: 'E1 archived',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
        requestId: uuid(),
      });
      if (!e1.ok) throw new Error('e1');
      const s1 = await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: owner.id,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        note: 'S1 for E1',
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });
      if (!s1.ok) throw new Error('s1');

      await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      await testRepos.expenses.unarchiveExpense({
        groupId,
        expenseId: e1.data.id,
        actorUserId: owner.id,
        requestId: uuid(),
      });
      const del = await testRepos.expenses.deleteExpense({
        groupId,
        expenseId: e1.data.id,
        expectedVersion: 3,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      expect(del.ok).toBe(true);

      // Unrelated expense E3 recreates identical ₹500 Bharat -> Asha debt
      const e3 = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: owner.id,
        payerUserId: owner.id,
        amountPaise: 100_000,
        expenseDate: '2026-12-16',
        category: 'TRAVEL',
        description: 'E3 unrelated cab',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
        requestId: uuid(),
      });
      expect(e3.ok).toBe(true);
      expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 50_000, [bharat.id]: -50_000 });

      const restored = await testRepos.expenses.unarchiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      expect(restored).toEqual({
        ok: true,
        data: {
          restoredCount: 0,
          restoredSettlementCount: 0,
          voidedOrphanedSettlementCount: 1,
        },
      });
      // E3 debt MUST remain completely unpaid; S1 is preserved as voided with audit history
      expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 50_000, [bharat.id]: -50_000 });

      const s1Row = await prisma.settlement.findUnique({ where: { id: s1.data.id } });
      expect(s1Row?.archivedAt).toBeNull();
      expect(s1Row?.archiveBatchId).toBeNull();
      expect(s1Row?.voidedAt).not.toBeNull();
      expect(s1Row?.voidReason).toContain('Voided automatically on restore');

      const audits = await prisma.auditEvent.findMany({
        where: { groupId, entityId: s1.data.id, action: 'SETTLEMENT_VOIDED' },
      });
      expect(audits).toHaveLength(1);
    }

    // Variant 2: Archive E1 + S1 -> Restore E1 -> Settle E1 with S2 -> Reverse E_rev+S3 -> Create E3 -> Restore All voids S1
    {
      const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
      const bharat = members[1]!;

      const e1 = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: owner.id,
        payerUserId: owner.id,
        amountPaise: 100_000,
        expenseDate: '2026-12-15',
        category: 'FOOD_AND_DRINKS',
        description: 'E1',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
        requestId: uuid(),
      });
      if (!e1.ok) throw new Error('e1');
      const s1 = await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: owner.id,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        note: 'S1 original',
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });
      if (!s1.ok) throw new Error('s1');

      await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      await testRepos.expenses.unarchiveExpense({
        groupId,
        expenseId: e1.data.id,
        actorUserId: owner.id,
        requestId: uuid(),
      });

      // Settle E1 via S2
      await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: owner.id,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        note: 'S2 for E1',
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });
      // Also record an unrelated reverse expense E_rev + S3 (tests S3 cannot cancel S2 inside batch capacity)
      await testRepos.expenses.createExpense({
        groupId,
        actorUserId: bharat.id,
        payerUserId: bharat.id,
        amountPaise: 100_000,
        expenseDate: '2026-12-15',
        category: 'OTHER',
        description: 'E_rev',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
        requestId: uuid(),
      });
      await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: owner.id,
        fromUserId: owner.id,
        toUserId: bharat.id,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        note: 'S3 for E_rev',
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });
      // Create unrelated E3 creating +₹500 / -₹500 debt again
      await testRepos.expenses.createExpense({
        groupId,
        actorUserId: owner.id,
        payerUserId: owner.id,
        amountPaise: 100_000,
        expenseDate: '2026-12-16',
        category: 'TRAVEL',
        description: 'E3 unrelated',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
        requestId: uuid(),
      });
      expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 50_000, [bharat.id]: -50_000 });

      const restored = await testRepos.expenses.unarchiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      expect(restored).toEqual({
        ok: true,
        data: {
          restoredCount: 0,
          restoredSettlementCount: 0,
          voidedOrphanedSettlementCount: 1,
        },
      });
      expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 50_000, [bharat.id]: -50_000 });

      const s1Row = await prisma.settlement.findUnique({ where: { id: s1.data.id } });
      expect(s1Row?.voidedAt).not.toBeNull();
    }

    // Variant 3: Archive B1 (E1+S1) -> Create E3+S3 -> Archive B2 -> Restore E1 & edit E1 -> Restore All voids S1, restores B2 (E3+S3)
    {
      const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
      const bharat = members[1]!;

      const e1 = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: owner.id,
        payerUserId: owner.id,
        amountPaise: 100_000,
        expenseDate: '2026-12-15',
        category: 'FOOD_AND_DRINKS',
        description: 'E1 batch 1',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
        requestId: uuid(),
      });
      if (!e1.ok) throw new Error('e1');
      const s1 = await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: owner.id,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        note: 'S1 batch 1',
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });
      if (!s1.ok) throw new Error('s1');
      await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });

      const e3 = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: owner.id,
        payerUserId: owner.id,
        amountPaise: 100_000,
        expenseDate: '2026-12-16',
        category: 'TRAVEL',
        description: 'E3 batch 2',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
        requestId: uuid(),
      });
      if (!e3.ok) throw new Error('e3');
      const s3 = await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: owner.id,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        note: 'S3 batch 2',
        idempotencyKey: uuid(),
        confirmDuplicate: true,
        now: NOW,
        requestId: uuid(),
      });
      if (!s3.ok) throw new Error('s3');
      await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });

      // Single-restore E1 from B1 then edit it (clears E1 archiveBatchId conservatively)
      await testRepos.expenses.unarchiveExpense({
        groupId,
        expenseId: e1.data.id,
        actorUserId: owner.id,
        requestId: uuid(),
      });
      const editedE1 = await testRepos.expenses.updateExpense({
        groupId,
        expenseId: e1.data.id,
        expectedVersion: 3,
        actorUserId: owner.id,
        payerUserId: owner.id,
        amountPaise: 40_000,
        expenseDate: '2026-12-15',
        category: 'FOOD_AND_DRINKS',
        description: 'E1 edited smaller',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(40_000, [owner.id, bharat.id]),
        requestId: uuid(),
      });
      expect(editedE1.ok).toBe(true);

      const restoreBoth = await testRepos.expenses.unarchiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      expect(restoreBoth).toEqual({
        ok: true,
        data: {
          restoredCount: 1,
          restoredSettlementCount: 1,
          voidedOrphanedSettlementCount: 1,
        },
      });
      // Only edited E1 remains open (+₹200 / -₹200); S1 is voided while B2 (E3 + S3) restored cleanly
      expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 20_000, [bharat.id]: -20_000 });
      const s1Row = await prisma.settlement.findUnique({ where: { id: s1.data.id } });
      const s3Row = await prisma.settlement.findUnique({ where: { id: s3.data.id } });
      expect(s1Row?.voidedAt).not.toBeNull();
      expect(s3Row?.voidedAt).toBeNull();
      expect(s3Row?.archivedAt).toBeNull();
      expect(s3Row?.archiveBatchId).toBeNull();

      // DB check constraint settlement_archive_batch_check blocks non-null archive_batch_id on non-archived settlement
      await expect(
        prisma.$executeRaw`UPDATE "settlement" SET "archive_batch_id" = gen_random_uuid() WHERE "id" = ${s3.data.id}::uuid`,
      ).rejects.toThrow(/settlement_archive_batch_check/);
    }
  });

  it('handles repeated archive/restore cycles with fresh batch IDs, 3-party simplified settlements, and concurrent batch races', async () => {
    // 1. Repeated archive -> individual restore -> re-archive (with S2) -> Restore All cycle + fresh batch IDs
    {
      const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
      const bharat = members[1]!;

      const e1 = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: owner.id,
        payerUserId: owner.id,
        amountPaise: 100_000,
        expenseDate: '2026-12-15',
        category: 'FOOD_AND_DRINKS',
        description: 'Cycle E1',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
        requestId: uuid(),
      });
      if (!e1.ok) throw new Error('e1');
      const s1 = await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: owner.id,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        note: 'S1 batch 1',
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });
      if (!s1.ok) throw new Error('s1');

      await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      const b1Expense = await prisma.expense.findUnique({ where: { id: e1.data.id } });
      const b1Settlement = await prisma.settlement.findUnique({ where: { id: s1.data.id } });
      expect(b1Expense?.archiveBatchId).not.toBeNull();
      expect(b1Expense?.archiveBatchId).toBe(b1Settlement?.archiveBatchId);
      const batch1Id = b1Expense!.archiveBatchId!;

      // Individual restore preserves originating B1 batch ID while unarchived
      await testRepos.expenses.unarchiveExpense({
        groupId,
        expenseId: e1.data.id,
        actorUserId: owner.id,
        requestId: uuid(),
      });
      expect(
        (await prisma.expense.findUnique({ where: { id: e1.data.id } }))?.archiveBatchId,
      ).toBe(batch1Id);

      // Re-record S2 settling E1, then run a fresh archiveAllExpenses (mints distinct batch2Id)
      const s2 = await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: owner.id,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        note: 'S2 batch 2',
        idempotencyKey: uuid(),
        confirmDuplicate: true,
        now: NOW,
        requestId: uuid(),
      });
      if (!s2.ok) throw new Error('s2');

      await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      const b2Expense = await prisma.expense.findUnique({ where: { id: e1.data.id } });
      const b2Settlement = await prisma.settlement.findUnique({ where: { id: s2.data.id } });
      const staleS1 = await prisma.settlement.findUnique({ where: { id: s1.data.id } });
      expect(b2Expense?.archiveBatchId).not.toBeNull();
      expect(b2Expense?.archiveBatchId).not.toBe(batch1Id);
      expect(b2Settlement?.archiveBatchId).toBe(b2Expense?.archiveBatchId);
      expect(staleS1?.archiveBatchId).toBe(batch1Id);

      // Restore All must void stale B1 settlement S1 and restore B2 (E1 + S2) cleanly
      const cycleRestore = await testRepos.expenses.unarchiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      expect(cycleRestore).toEqual({
        ok: true,
        data: {
          restoredCount: 1,
          restoredSettlementCount: 1,
          voidedOrphanedSettlementCount: 1,
        },
      });
      expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 0, [bharat.id]: 0 });

      const e1Final = await prisma.expense.findUnique({ where: { id: e1.data.id } });
      const s1Final = await prisma.settlement.findUnique({ where: { id: s1.data.id } });
      const s2Final = await prisma.settlement.findUnique({ where: { id: s2.data.id } });
      expect(e1Final?.archiveBatchId).toBeNull();
      expect(s1Final?.voidedAt).not.toBeNull();
      expect(s1Final?.archiveBatchId).toBeNull();
      expect(s2Final?.voidedAt).toBeNull();
      expect(s2Final?.archiveBatchId).toBeNull();

      // Archiving again mints yet another fresh batch ID distinct from both prior batches
      await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      const b3Expense = await prisma.expense.findUnique({ where: { id: e1.data.id } });
      expect(b3Expense?.archiveBatchId).not.toBeNull();
      expect(b3Expense?.archiveBatchId).not.toBe(batch1Id);
      expect(b3Expense?.archiveBatchId).not.toBe(b2Expense?.archiveBatchId);
    }

    // 2. 3-party simplified settlement: S_bc (Bharat -> Chitra) settles live group to 0/0/0; Restore All voids S1 (Bharat -> Asha)
    {
      const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat', 'Chitra']);
      const bharat = members[1]!;
      const chitra = members[2]!;

      const e1 = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: owner.id,
        payerUserId: owner.id,
        amountPaise: 100_000,
        expenseDate: '2026-12-15',
        category: 'FOOD_AND_DRINKS',
        description: 'E1 Asha/Bharat',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
        requestId: uuid(),
      });
      if (!e1.ok) throw new Error('e1');
      const s1 = await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: owner.id,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        note: 'S1 Bharat -> Asha',
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });
      if (!s1.ok) throw new Error('s1');

      await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      await testRepos.expenses.unarchiveExpense({
        groupId,
        expenseId: e1.data.id,
        actorUserId: owner.id,
        requestId: uuid(),
      });

      // Chitra pays ₹1,000 shared with Asha -> simplified debt is now Bharat -> Chitra ₹500
      await testRepos.expenses.createExpense({
        groupId,
        actorUserId: chitra.id,
        payerUserId: chitra.id,
        amountPaise: 100_000,
        expenseDate: '2026-12-15',
        category: 'OTHER',
        description: 'E_c Chitra/Asha',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [owner.id, chitra.id]),
        requestId: uuid(),
      });
      const sBc = await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: chitra.id,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        note: 'Simplified Bharat -> Chitra',
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });
      expect(sBc.ok).toBe(true);
      expect(await netsOf(groupId, owner.id)).toEqual({
        [owner.id]: 0,
        [bharat.id]: 0,
        [chitra.id]: 0,
      });

      const res = await testRepos.expenses.unarchiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      expect(res).toEqual({
        ok: true,
        data: {
          restoredCount: 0,
          restoredSettlementCount: 0,
          voidedOrphanedSettlementCount: 1,
        },
      });
      expect(await netsOf(groupId, owner.id)).toEqual({
        [owner.id]: 0,
        [bharat.id]: 0,
        [chitra.id]: 0,
      });
    }

    // 3. Concurrent race: createSettlement(S2) vs unarchiveAllExpenses() serialized by group FOR UPDATE lock
    {
      const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
      const bharat = members[1]!;

      const e1 = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: owner.id,
        payerUserId: owner.id,
        amountPaise: 100_000,
        expenseDate: '2026-12-15',
        category: 'FOOD_AND_DRINKS',
        description: 'Race E1',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
        requestId: uuid(),
      });
      if (!e1.ok) throw new Error('e1');
      const s1 = await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: owner.id,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        note: 'S1',
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });
      if (!s1.ok) throw new Error('s1');

      await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      await testRepos.expenses.unarchiveExpense({
        groupId,
        expenseId: e1.data.id,
        actorUserId: owner.id,
        requestId: uuid(),
      });

      const [rSettle, rRestore] = await Promise.all([
        testRepos.settlements.createSettlement({
          groupId,
          actorUserId: bharat.id,
          fromUserId: bharat.id,
          toUserId: owner.id,
          amountPaise: 50_000,
          settledOn: '2026-12-15',
          note: 'Concurrent S2',
          idempotencyKey: uuid(),
          confirmDuplicate: true,
          now: NOW,
          requestId: uuid(),
        }),
        testRepos.expenses.unarchiveAllExpenses({
          groupId,
          actorUserId: owner.id,
          now: NOW,
          requestId: uuid(),
        }),
      ]);

      // Either S2 commits first (then Restore All voids S1) OR Restore All restores S1 first (then S2 fails exceed check)
      expect(rRestore.ok).toBe(true);
      if (rSettle.ok) {
        if (rRestore.ok) {
          expect(rRestore.data.voidedOrphanedSettlementCount).toBe(1);
          expect(rRestore.data.restoredSettlementCount).toBe(0);
        }
      } else {
        expect(rSettle.code).toBe('SETTLEMENT_EXCEEDS_BALANCE');
        if (rRestore.ok) {
          expect(rRestore.data.restoredSettlementCount).toBe(1);
          expect(rRestore.data.voidedOrphanedSettlementCount).toBe(0);
        }
      }
      expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 0, [bharat.id]: 0 });

      const activeSettlementsCount = await prisma.settlement.count({
        where: { groupId, voidedAt: null, archivedAt: null },
      });
      expect(activeSettlementsCount).toBe(1);
    }

    // 4. Concurrent race: deleteExpense(E1) vs unarchiveAllExpenses() serialized safely via group lock
    {
      const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
      const bharat = members[1]!;

      const e1 = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: owner.id,
        payerUserId: owner.id,
        amountPaise: 100_000,
        expenseDate: '2026-12-15',
        category: 'OTHER',
        description: 'Race delete vs restore',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
        requestId: uuid(),
      });
      if (!e1.ok) throw new Error('e1');
      const s1 = await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharat.id,
        fromUserId: bharat.id,
        toUserId: owner.id,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        note: 'S1',
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });
      if (!s1.ok) throw new Error('s1');
      await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: owner.id,
        now: NOW,
        requestId: uuid(),
      });
      await testRepos.expenses.unarchiveExpense({
        groupId,
        expenseId: e1.data.id,
        actorUserId: owner.id,
        requestId: uuid(),
      });

      const [rDelete, rRestore] = await Promise.all([
        testRepos.expenses.deleteExpense({
          groupId,
          expenseId: e1.data.id,
          expectedVersion: 3,
          actorUserId: owner.id,
          now: NOW,
          requestId: uuid(),
        }),
        testRepos.expenses.unarchiveAllExpenses({
          groupId,
          actorUserId: owner.id,
          now: NOW,
          requestId: uuid(),
        }),
      ]);

      expect(rDelete.ok).toBe(true);
      expect(rRestore.ok).toBe(true);
      const e1After = await prisma.expense.findUnique({ where: { id: e1.data.id } });
      expect(e1After?.deletedAt).not.toBeNull();
      expect(e1After?.archiveBatchId).toBeNull();
      const s1After = await prisma.settlement.findUnique({ where: { id: s1.data.id } });
      expect(s1After?.archivedAt).toBeNull();
      expect(s1After?.archiveBatchId).toBeNull();
      // Sum of nets invariant always equals zero
      const nets = await netsOf(groupId, owner.id);
      expect((nets[owner.id] ?? 0) + (nets[bharat.id] ?? 0)).toBe(0);
    }
  });
});
