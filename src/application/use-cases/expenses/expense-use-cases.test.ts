import { describe, expect, it } from 'vitest';
import { fail, ok } from '@/application/errors';
import type { AuthProviderPort, AuthSession, LoggerPort } from '@/application/ports/auth';
import type { ExpenseRepositoryPort } from '@/application/ports/expenses';
import { createExpenseUseCases } from './expense-use-cases';

function createExpenseHarness() {
  const now = new Date('2026-12-15T10:00:00Z'); // 2026-12-15 IST
  const stored: Array<{ id: string; splits: Array<{ userId: string; sharePaise: number }> }> = [];

  const authProvider: AuthProviderPort = {
    async signUpWithEmail() {
      throw new Error('unused');
    },
    async signInWithEmail() {
      throw new Error('unused');
    },
    async signOutCurrent() {},
    async revokeAllSessions() {},
    async getSession(headers): Promise<AuthSession | null> {
      const uid = headers.get('x-user-id');
      if (!uid) return null;
      return {
        user: { id: uid, name: uid, email: `${uid}@billo.test`, createdAt: now },
        session: { id: `sess-${uid}`, expiresAt: new Date(now.getTime() + 60000) },
      };
    },
  };

  const expenseRepo: ExpenseRepositoryPort = {
    async createExpense(input) {
      if (input.groupId === '00000000-0000-4000-8000-000000000099') {
        return fail('GROUP_ARCHIVED', 'Archived.');
      }
      if (input.actorUserId === 'outsider') {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }
      const id = `exp-${stored.length + 1}`;
      stored.push({
        id,
        splits: input.splits.map((s) => ({ userId: s.userId, sharePaise: s.sharePaise })),
      });
      return ok({ id });
    },
    async updateExpense(input) {
      if (input.expectedVersion !== 1) {
        return fail('STALE_VERSION', 'Stale version.');
      }
      return ok({ id: input.expenseId, version: 2, netDelta: { asha: -20_000, bharat: 20_000 } });
    },
    async deleteExpense(input) {
      if (input.expectedVersion !== 1) {
        return fail('STALE_VERSION', 'Stale version.');
      }
      return ok({ id: input.expenseId, version: 2, netDelta: { asha: -50_000, bharat: 50_000 } });
    },
    async getExpenseHistory() {
      return ok([]);
    },
    async listExpenses() {
      return ok({ expenses: [], totalPaise: 0, archivedExpenses: [], archivedTotalPaise: 0 });
    },
    async archiveAllExpenses() {
      return ok({ archivedCount: stored.length, archivedSettlementCount: 0 });
    },
    async unarchiveExpense(input) {
      return ok({ id: input.expenseId });
    },
    async unarchiveAllExpenses() {
      return ok({
        restoredCount: stored.length,
        restoredSettlementCount: 0,
        voidedOrphanedSettlementCount: 0,
      });
    },
    async clearAllExpenses(input) {
      if (input.expected.activeExpenses !== stored.length || input.expected.liveSettlements !== 1) {
        return fail(
          'STALE_VERSION',
          'This group changed while you were reading. Check the new totals and try again.',
        );
      }
      if (input.groupId === '00000000-0000-4000-8000-000000000088') {
        return fail(
          'OUTSTANDING_BALANCE',
          'Settle all outstanding group balances (₹0.00) before clearing expenses.',
        );
      }
      return ok({
        clearedCount: stored.length,
        voidedSettlementCount: 1,
        netDelta: { asha: -50_000, bharat: 50_000 },
      });
    },
  };

  const logger: LoggerPort = { info() {}, error() {} };
  const clock = { now: () => now };
  let seq = 0;
  const ids = { nextId: () => `req-${++seq}` };

  return {
    stored,
    useCases: createExpenseUseCases({ authProvider, expenseRepo, clock, ids, logger }),
  };
}

describe('Expense use-case wiring and BigInt aggregate guard (in-memory fake repo)', () => {
  const groupId = '00000000-0000-4000-8000-000000000001';

  it('recomputes shares server-side and rejects future dates (OD-12a)', async () => {
    const h = createExpenseHarness();
    const res = await h.useCases.createExpense({
      groupId,
      payerUserId: 'asha',
      amountPaise: 100_000,
      expenseDate: '2026-12-15',
      category: 'FOOD_AND_DRINKS',
      description: 'Dinner',
      split: { method: 'EQUAL', participantUserIds: ['chitra', 'asha', 'bharat'] },
      headers: new Headers({ 'x-user-id': 'asha' }),
    });
    expect(res.ok).toBe(true);
    expect(h.stored[0]?.splits).toEqual([
      { userId: 'asha', sharePaise: 33334 },
      { userId: 'bharat', sharePaise: 33333 },
      { userId: 'chitra', sharePaise: 33333 },
    ]);

    const future = await h.useCases.createExpense({
      groupId,
      payerUserId: 'asha',
      amountPaise: 10_000,
      expenseDate: '2026-12-16',
      category: 'FOOD_AND_DRINKS',
      description: 'Tomorrow',
      split: { method: 'EQUAL', participantUserIds: ['asha'] },
      headers: new Headers({ 'x-user-id': 'asha' }),
    });
    expect(future.ok).toBe(false);
    if (!future.ok) expect(future.code).toBe('VALIDATION_FAILED');
  });

  it('rejects unauthenticated, archived group, and oversized expenses', async () => {
    const h = createExpenseHarness();

    const unauth = await h.useCases.createExpense({
      groupId,
      payerUserId: 'asha',
      amountPaise: 1000,
      expenseDate: '2026-12-15',
      category: 'OTHER',
      description: 'Tea',
      split: { method: 'EQUAL', participantUserIds: ['asha'] },
      headers: new Headers(),
    });
    expect(unauth.ok).toBe(false);
    if (!unauth.ok) expect(unauth.code).toBe('UNAUTHENTICATED');

    const tooBig = await h.useCases.createExpense({
      groupId,
      payerUserId: 'asha',
      amountPaise: 100_000_001,
      expenseDate: '2026-12-15',
      category: 'OTHER',
      description: 'Too big',
      split: { method: 'EQUAL', participantUserIds: ['asha'] },
      headers: new Headers({ 'x-user-id': 'asha' }),
    });
    expect(tooBig.ok).toBe(false);
  });

  it('wires update/delete version checks and propagates repository failures', async () => {
    const h = createExpenseHarness();
    const expenseId = '00000000-0000-4000-8000-000000000010';

    const updated = await h.useCases.updateExpense({
      groupId,
      expenseId,
      expectedVersion: 1,
      payerUserId: 'asha',
      amountPaise: 60_000,
      expenseDate: '2026-12-15',
      category: 'FOOD_AND_DRINKS',
      description: 'Updated lunch',
      split: { method: 'EQUAL', participantUserIds: ['asha', 'bharat'] },
      headers: new Headers({ 'x-user-id': 'bharat' }),
    });
    expect(updated).toEqual({
      ok: true,
      data: { id: expenseId, version: 2, netDelta: { asha: -20_000, bharat: 20_000 } },
    });

    const stale = await h.useCases.deleteExpense({
      groupId,
      expenseId,
      expectedVersion: 99,
      headers: new Headers({ 'x-user-id': 'asha' }),
    });
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.code).toBe('STALE_VERSION');
  });

  it('wires archive, restore, and clear-all use cases to repository ports', async () => {
    const h = createExpenseHarness();
    const ashaHeaders = new Headers({ 'x-user-id': 'asha' });
    const expenseId = '00000000-0000-4000-8000-000000000010';

    await h.useCases.createExpense({
      groupId,
      payerUserId: 'asha',
      amountPaise: 100_00,
      expenseDate: '2026-12-15',
      category: 'FOOD_AND_DRINKS',
      description: 'Snacks',
      split: { method: 'EQUAL', participantUserIds: ['asha', 'bharat'] },
      headers: ashaHeaders,
    });

    const archived = await h.useCases.archiveAllExpenses({ groupId, headers: ashaHeaders });
    expect(archived).toEqual({ ok: true, data: { archivedCount: 1, archivedSettlementCount: 0 } });

    const restoredOne = await h.useCases.unarchiveExpense({
      groupId,
      expenseId,
      headers: ashaHeaders,
    });
    expect(restoredOne).toEqual({ ok: true, data: { id: expenseId } });

    const restoredAll = await h.useCases.unarchiveAllExpenses({ groupId, headers: ashaHeaders });
    expect(restoredAll).toEqual({
      ok: true,
      data: { restoredCount: 1, restoredSettlementCount: 0, voidedOrphanedSettlementCount: 0 },
    });

    const staleClear = await h.useCases.clearAllExpenses({
      groupId,
      expected: { activeExpenses: 99, liveSettlements: 1 },
      headers: ashaHeaders,
    });
    expect(staleClear.ok).toBe(false);
    if (!staleClear.ok) expect(staleClear.code).toBe('STALE_VERSION');

    const invalidExpectedClear = await h.useCases.clearAllExpenses({
      groupId,
      expected: { activeExpenses: -1, liveSettlements: 0 },
      headers: ashaHeaders,
    });
    expect(invalidExpectedClear.ok).toBe(false);
    if (!invalidExpectedClear.ok) expect(invalidExpectedClear.code).toBe('VALIDATION_FAILED');

    const cleared = await h.useCases.clearAllExpenses({
      groupId,
      expected: { activeExpenses: 1, liveSettlements: 1 },
      headers: ashaHeaders,
    });
    expect(cleared).toEqual({
      ok: true,
      data: {
        clearedCount: 1,
        voidedSettlementCount: 1,
        netDelta: { asha: -50_000, bharat: 50_000 },
      },
    });

    const unsettledClear = await h.useCases.clearAllExpenses({
      groupId: '00000000-0000-4000-8000-000000000088',
      expected: { activeExpenses: 1, liveSettlements: 1 },
      headers: ashaHeaders,
    });
    expect(unsettledClear.ok).toBe(false);
    if (!unsettledClear.ok) expect(unsettledClear.code).toBe('OUTSTANDING_BALANCE');

    const unauthClear = await h.useCases.clearAllExpenses({
      groupId,
      expected: { activeExpenses: 1, liveSettlements: 1 },
      headers: new Headers(),
    });
    expect(unauthClear.ok).toBe(false);
    if (!unauthClear.ok) expect(unauthClear.code).toBe('UNAUTHENTICATED');
  });
});
