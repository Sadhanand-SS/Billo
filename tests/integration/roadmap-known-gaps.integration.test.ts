import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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

describe('Review findings regression specs (Batch 3 & Batch 4 fixed)', () => {
  afterAll(async () => {
    await disconnectPrismaAfterTests();
  });

  describe('F-01: archived expenses must not count in balances, dashboard, or analytics', () => {
    let groupId: string;
    let ownerId: string;
    let bharatId: string;

    beforeAll(async () => {
      const seeded = await seedGroupWithMembers(['Asha', 'Bharat']);
      groupId = seeded.groupId;
      ownerId = seeded.owner.id;
      bharatId = seeded.members[1]!.id;

      const created = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: ownerId,
        payerUserId: ownerId,
        amountPaise: 100_000,
        expenseDate: '2026-12-15',
        category: 'FOOD_AND_DRINKS',
        description: 'Archived dinner',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [ownerId, bharatId]),
        requestId: uuid(),
      });
      if (!created.ok) throw new Error(`Setup createExpense failed: ${created.message}`);

      const preLedger = await testRepos.ledger.getGroupLedger(groupId, ownerId);
      if (!preLedger.ok || preLedger.data.totalSpendingPaise !== 100_000) {
        throw new Error('Expected ₹1,000 spending before archiving');
      }

      const archived = await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: ownerId,
        now: NOW,
        requestId: uuid(),
      });
      if (!archived.ok || archived.data.archivedCount !== 1) {
        throw new Error('Setup archiveAllExpenses failed');
      }
    });

    it('F-01: archiving expenses removes them from ledger, dashboard, and analytics totals', async () => {
      const ledger = await testRepos.ledger.getGroupLedger(groupId, ownerId);
      expect(ledger.ok).toBe(true);
      if (ledger.ok) {
        expect(ledger.data.totalSpendingPaise).toBe(0);
      }
      expect(await netsOf(groupId, ownerId)).toEqual({
        [ownerId]: 0,
        [bharatId]: 0,
      });

      const dash = await testRepos.ledger.getDashboardPosition(ownerId);
      expect(dash.totalOwedToMePaise).toBe(0);

      const analytics = await testRepos.analytics.getAnalyticsReport({
        actorUserId: ownerId,
        criteria: { groupId },
      });
      expect(analytics.ok).toBe(true);
      if (analytics.ok) {
        expect(analytics.data.totalSpendingPaise).toBe(0);
      }
    });
  });

  describe('F-03: settlements must be archived with expenses and cannot be voided while archived', () => {
    let groupId: string;
    let ownerId: string;
    let settlementId: string;

    beforeAll(async () => {
      const seeded = await seedGroupWithMembers(['Asha', 'Bharat']);
      groupId = seeded.groupId;
      ownerId = seeded.owner.id;
      const bharatId = seeded.members[1]!.id;

      const exp = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: ownerId,
        payerUserId: ownerId,
        amountPaise: 100_000,
        expenseDate: '2026-12-15',
        category: 'STAY',
        description: 'Trip',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [ownerId, bharatId]),
        requestId: uuid(),
      });
      if (!exp.ok) throw new Error(`Setup createExpense failed: ${exp.message}`);

      const set = await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharatId,
        fromUserId: bharatId,
        toUserId: ownerId,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        note: null,
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });
      if (!set.ok) throw new Error(`Setup createSettlement failed: ${set.message}`);
      settlementId = set.data.id;

      const archived = await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: ownerId,
        now: NOW,
        requestId: uuid(),
      });
      if (!archived.ok) throw new Error(`Setup archiveAllExpenses failed: ${archived.message}`);
    });

    it('F-03: voiding an archived settlement is refused with VALIDATION_FAILED until restored', async () => {
      const voidRes = await testRepos.settlements.voidSettlement({
        groupId,
        settlementId,
        actorUserId: ownerId,
        voidReason: 'Should require restore first',
        now: NOW,
        requestId: uuid(),
      });
      expect(voidRes).toMatchObject({ ok: false, code: 'VALIDATION_FAILED' });
    });
  });

  describe('F-06 (Batch 4): voiding a settlement involving a departed member must be refused', () => {
    let groupId: string;
    let ownerId: string;
    let bharatId: string;
    let settlementId: string;

    beforeAll(async () => {
      const seeded = await seedGroupWithMembers(['Asha', 'Bharat']);
      groupId = seeded.groupId;
      ownerId = seeded.owner.id;
      bharatId = seeded.members[1]!.id;

      const exp = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: ownerId,
        payerUserId: ownerId,
        amountPaise: 100_000,
        expenseDate: '2026-12-15',
        category: 'FOOD_AND_DRINKS',
        description: 'Dinner',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(100_000, [ownerId, bharatId]),
        requestId: uuid(),
      });
      if (!exp.ok) throw new Error(`Setup createExpense failed: ${exp.message}`);

      const set = await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharatId,
        fromUserId: bharatId,
        toUserId: ownerId,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        note: null,
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });
      if (!set.ok) throw new Error(`Setup createSettlement failed: ${set.message}`);
      settlementId = set.data.id;

      const left = await testRepos.groups.leaveGroup({
        groupId,
        actorUserId: bharatId,
        requestId: uuid(),
        now: NOW,
      });
      if (!left.ok) throw new Error(`Setup leaveGroup failed: ${left.message}`);
    });

    it('F-06: voiding a settlement involving a departed member returns FORMER_MEMBER_AFFECTED', async () => {
      const auditsBefore = await prisma.auditEvent.count({ where: { groupId } });
      const voidRes = await testRepos.settlements.voidSettlement({
        groupId,
        settlementId,
        actorUserId: ownerId,
        voidReason: 'Test void after leave',
        now: NOW,
        requestId: uuid(),
      });
      expect(voidRes).toMatchObject({ ok: false, code: 'FORMER_MEMBER_AFFECTED' });
      expect(await netsOf(groupId, ownerId)).toEqual({
        [ownerId]: 0,
        [bharatId]: 0,
      });
      expect(await prisma.auditEvent.count({ where: { groupId } })).toBe(auditsBefore);
    });
  });

  describe('F-07: archiveAll and unarchiveAll must record audit events', () => {
    let groupId: string;

    beforeAll(async () => {
      const seeded = await seedGroupWithMembers(['Asha', 'Bharat']);
      groupId = seeded.groupId;
      const ownerId = seeded.owner.id;
      const bharatId = seeded.members[1]!.id;

      const exp = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: ownerId,
        payerUserId: ownerId,
        amountPaise: 40_000,
        expenseDate: '2026-12-15',
        category: 'TRANSPORT',
        description: 'Cab',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(40_000, [ownerId, bharatId]),
        requestId: uuid(),
      });
      if (!exp.ok) throw new Error(`Setup createExpense failed: ${exp.message}`);

      const archived = await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: ownerId,
        now: NOW,
        requestId: uuid(),
      });
      if (!archived.ok) throw new Error(`Setup archiveAllExpenses failed: ${archived.message}`);

      const restored = await testRepos.expenses.unarchiveAllExpenses({
        groupId,
        actorUserId: ownerId,
        now: NOW,
        requestId: uuid(),
      });
      if (!restored.ok) throw new Error(`Setup unarchiveAllExpenses failed: ${restored.message}`);
    });

    it('F-07: archiveAll and unarchiveAll write EXPENSES_ARCHIVED and EXPENSES_RESTORED audit events', async () => {
      const events = await prisma.auditEvent.findMany({
        where: { groupId },
        orderBy: { id: 'asc' },
      });
      const actions = events.map((e) => String(e.action));
      expect(actions).toContain('EXPENSES_ARCHIVED');
      expect(actions).toContain('EXPENSES_RESTORED');
    });
  });

  describe('F-19: clearAll must allow groups whose former members are already at ₹0.00', () => {
    let groupId: string;
    let ownerId: string;

    beforeAll(async () => {
      const seeded = await seedGroupWithMembers(['Asha', 'Bharat']);
      groupId = seeded.groupId;
      ownerId = seeded.owner.id;
      const bharatId = seeded.members[1]!.id;

      const exp = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: ownerId,
        payerUserId: ownerId,
        amountPaise: 60_000,
        expenseDate: '2026-12-15',
        category: 'FOOD_AND_DRINKS',
        description: 'Settled pizza',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(60_000, [ownerId, bharatId]),
        requestId: uuid(),
      });
      if (!exp.ok) throw new Error(`Setup createExpense failed: ${exp.message}`);

      const set = await testRepos.settlements.createSettlement({
        groupId,
        actorUserId: bharatId,
        fromUserId: bharatId,
        toUserId: ownerId,
        amountPaise: 30_000,
        settledOn: '2026-12-15',
        note: null,
        idempotencyKey: uuid(),
        confirmDuplicate: false,
        now: NOW,
        requestId: uuid(),
      });
      if (!set.ok) throw new Error(`Setup createSettlement failed: ${set.message}`);

      const left = await testRepos.groups.leaveGroup({
        groupId,
        actorUserId: bharatId,
        requestId: uuid(),
        now: NOW,
      });
      if (!left.ok) throw new Error(`Setup leaveGroup failed: ${left.message}`);
    });

    it('F-19: clearAll succeeds when a former member is at ₹0.00 net balance', async () => {
      const cleared = await testRepos.expenses.clearAllExpenses({
        groupId,
        actorUserId: ownerId,
        expected: { activeExpenses: 1, liveSettlements: 1 },
        now: NOW,
        requestId: uuid(),
      });
      expect(cleared).toMatchObject({
        ok: true,
        data: { clearedCount: 1, voidedSettlementCount: 1 },
      });
    });
  });

  describe('F-20: archived expenses cannot be edited or deleted directly until restored', () => {
    let groupId: string;
    let ownerId: string;
    let bharatId: string;
    let expenseId: string;

    beforeAll(async () => {
      const seeded = await seedGroupWithMembers(['Asha', 'Bharat']);
      groupId = seeded.groupId;
      ownerId = seeded.owner.id;
      bharatId = seeded.members[1]!.id;

      const exp = await testRepos.expenses.createExpense({
        groupId,
        actorUserId: ownerId,
        payerUserId: ownerId,
        amountPaise: 20_000,
        expenseDate: '2026-12-15',
        category: 'OTHER',
        description: 'Archived item',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(20_000, [ownerId, bharatId]),
        requestId: uuid(),
      });
      if (!exp.ok) throw new Error(`Setup createExpense failed: ${exp.message}`);
      expenseId = exp.data.id;

      const archived = await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: ownerId,
        now: NOW,
        requestId: uuid(),
      });
      if (!archived.ok) throw new Error(`Setup archiveAllExpenses failed: ${archived.message}`);
    });

    it('F-20: editing or deleting an archived expense is refused with STALE_VERSION until restored', async () => {
      const updateRes = await testRepos.expenses.updateExpense({
        groupId,
        expenseId,
        expectedVersion: 1,
        actorUserId: ownerId,
        payerUserId: ownerId,
        amountPaise: 25_000,
        expenseDate: '2026-12-15',
        category: 'OTHER',
        description: 'Sneaky edit',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(25_000, [ownerId, bharatId]),
        requestId: uuid(),
      });
      expect(updateRes).toMatchObject({ ok: false, code: 'STALE_VERSION' });

      const deleteRes = await testRepos.expenses.deleteExpense({
        groupId,
        expenseId,
        expectedVersion: 1,
        actorUserId: ownerId,
        now: NOW,
        requestId: uuid(),
      });
      expect(deleteRes).toMatchObject({ ok: false, code: 'STALE_VERSION' });
    });
  });
});
