import { describe, expect, it } from 'vitest';
import { computeLedger } from '../ledger/compute-ledger';
import type { LedgerExpenseInput, LedgerSettlementInput } from '../ledger/net-balances';
import type { MembershipSnapshot } from '../policies/group-policies';
import { computeEqualSplit } from '../splits/split-engine';
import { toPaise } from '../money/paise';
import {
  canEditExpense,
  checkClearAllPreconditions,
  checkFormerMemberInvariant,
  computeExpenseEffectDelta,
} from './expense-edit-rules';

describe('expense edit & delete domain rules (§7.4 X1-X6, INV-11, OD-2a)', () => {
  // Baseline from §7.4: Asha pays ₹1,000 split equally with Bharat; Bharat settles ₹500
  const e1Baseline: LedgerExpenseInput = {
    payerUserId: 'asha',
    amountPaise: 100_000,
    splits: [
      { userId: 'asha', sharePaise: 50_000 },
      { userId: 'bharat', sharePaise: 50_000 },
    ],
  };
  const s1Settlement: LedgerSettlementInput = {
    fromUserId: 'bharat',
    toUserId: 'asha',
    amountPaise: 50_000,
  };

  it('OD-2a: allows any active member in non-archived group; blocks non-active or archived', () => {
    const active: MembershipSnapshot = {
      groupId: 'g1',
      userId: 'bharat',
      role: 'MEMBER',
      status: 'ACTIVE',
    };
    const left: MembershipSnapshot = {
      groupId: 'g1',
      userId: 'chitra',
      role: 'MEMBER',
      status: 'LEFT',
    };
    expect(canEditExpense(active, false)).toEqual({ allowed: true });
    expect(canEditExpense(active, true)).toMatchObject({ allowed: false, code: 'GROUP_ARCHIVED' });
    expect(canEditExpense(left, false)).toMatchObject({ allowed: false, code: 'NOT_A_MEMBER' });
  });

  it('X1: lowering E1 after settlement creates a credit (Asha owes Bharat ₹200)', () => {
    const edited: LedgerExpenseInput = {
      payerUserId: 'asha',
      amountPaise: 60_000,
      splits: [
        { userId: 'asha', sharePaise: 30_000 },
        { userId: 'bharat', sharePaise: 30_000 },
      ],
    };

    const ledger = computeLedger(['asha', 'bharat'], [edited], [s1Settlement]);
    expect(ledger.members.get('asha')?.netPaise).toBe(-20_000);
    expect(ledger.members.get('bharat')?.netPaise).toBe(20_000);
    expect(computeExpenseEffectDelta({ oldExpense: e1Baseline, newExpense: edited })).toEqual({
      asha: -20_000,
      bharat: 20_000,
    });
  });

  it('X2: raising E1 after settlement reopens debt (Bharat owes Asha ₹200)', () => {
    const edited: LedgerExpenseInput = {
      payerUserId: 'asha',
      amountPaise: 140_000,
      splits: [
        { userId: 'asha', sharePaise: 70_000 },
        { userId: 'bharat', sharePaise: 70_000 },
      ],
    };

    const ledger = computeLedger(['asha', 'bharat'], [edited], [s1Settlement]);
    expect(ledger.members.get('asha')?.netPaise).toBe(20_000);
    expect(ledger.members.get('bharat')?.netPaise).toBe(-20_000);
    expect(computeExpenseEffectDelta({ oldExpense: e1Baseline, newExpense: edited })).toEqual({
      asha: 20_000,
      bharat: -20_000,
    });
  });

  it('X3: swapping payer to Bharat makes Asha owe Bharat ₹1,000', () => {
    const edited: LedgerExpenseInput = {
      payerUserId: 'bharat',
      amountPaise: 100_000,
      splits: [
        { userId: 'asha', sharePaise: 50_000 },
        { userId: 'bharat', sharePaise: 50_000 },
      ],
    };

    const ledger = computeLedger(['asha', 'bharat'], [edited], [s1Settlement]);
    expect(ledger.members.get('asha')?.netPaise).toBe(-100_000);
    expect(ledger.members.get('bharat')?.netPaise).toBe(100_000);
    expect(computeExpenseEffectDelta({ oldExpense: e1Baseline, newExpense: edited })).toEqual({
      asha: -100_000,
      bharat: 100_000,
    });
  });

  it('X4: deleting E1 leaves S1 intact (Asha owes Bharat ₹500)', () => {
    const ledger = computeLedger(['asha', 'bharat'], [], [s1Settlement]);
    expect(ledger.members.get('asha')?.netPaise).toBe(-50_000);
    expect(ledger.members.get('bharat')?.netPaise).toBe(50_000);
    expect(computeExpenseEffectDelta({ oldExpense: e1Baseline, newExpense: null })).toEqual({
      asha: -50_000,
      bharat: 50_000,
    });
  });

  it('X5 (INV-11): allows metadata-only edit with former member; blocks amount/split/delete changes', () => {
    const split900 = computeEqualSplit(toPaise(90_000), ['asha', 'bharat', 'chitra']);
    if (!split900.ok) throw new Error('expected valid split');
    const e2: LedgerExpenseInput = {
      payerUserId: 'asha',
      amountPaise: 90_000,
      splits: split900.splits.map((s) => ({ userId: s.userId, sharePaise: s.sharePaise })),
    };
    const activeSet = new Set(['asha', 'bharat']); // chitra left
    const names = new Map([['chitra', 'Chitra']]);

    // Same paid & shares (e.g. description/category change) -> allowed
    expect(
      checkFormerMemberInvariant({
        oldExpense: e2,
        newExpense: e2,
        activeMemberIds: activeSet,
        nameById: names,
      }),
    ).toEqual({ allowed: true });

    // Changing amount changes Chitra's share -> FORMER_MEMBER_AFFECTED
    const split1200 = computeEqualSplit(toPaise(120_000), ['asha', 'bharat', 'chitra']);
    if (!split1200.ok) throw new Error('expected valid split');
    const e2Edited: LedgerExpenseInput = {
      payerUserId: 'asha',
      amountPaise: 120_000,
      splits: split1200.splits.map((s) => ({ userId: s.userId, sharePaise: s.sharePaise })),
    };
    const blockedEdit = checkFormerMemberInvariant({
      oldExpense: e2,
      newExpense: e2Edited,
      activeMemberIds: activeSet,
      nameById: names,
    });
    expect(blockedEdit.allowed).toBe(false);
    if (!blockedEdit.allowed) {
      expect(blockedEdit.code).toBe('FORMER_MEMBER_AFFECTED');
      expect(blockedEdit.message).toContain('Chitra');
    }

    // Deleting E2 also changes Chitra's share -> FORMER_MEMBER_AFFECTED
    const blockedDelete = checkFormerMemberInvariant({
      oldExpense: e2,
      newExpense: null,
      activeMemberIds: activeSet,
      nameById: names,
    });
    expect(blockedDelete.allowed).toBe(false);
    if (!blockedDelete.allowed) {
      expect(blockedDelete.code).toBe('FORMER_MEMBER_AFFECTED');
    }
  });

  it('RC-02 step 1 & RC-04: clear-all preconditions refuse stale counts, any archived expenses, empty groups, and unsettled nets', () => {
    const zeroNets = new Map([
      ['asha', 0],
      ['bharat', 0],
    ]);
    const unsettledNets = new Map([
      ['asha', 50_000],
      ['bharat', -50_000],
    ]);

    // Stale counts rejected before other checks
    expect(
      checkClearAllPreconditions({
        activeExpenseCount: 2,
        archivedExpenseCount: 0,
        liveSettlementCount: 1,
        expectedActiveExpenses: 1,
        expectedLiveSettlements: 1,
        netsBefore: zeroNets,
      }),
    ).toMatchObject({ allowed: false, code: 'STALE_VERSION' });

    expect(
      checkClearAllPreconditions({
        activeExpenseCount: 1,
        archivedExpenseCount: 0,
        liveSettlementCount: 2,
        expectedActiveExpenses: 1,
        expectedLiveSettlements: 1,
        netsBefore: zeroNets,
      }),
    ).toMatchObject({ allowed: false, code: 'STALE_VERSION' });

    // RC-02 step 1: Any archived expense blocks clearing even if active expenses are settled
    expect(
      checkClearAllPreconditions({
        activeExpenseCount: 1,
        archivedExpenseCount: 1,
        liveSettlementCount: 1,
        expectedActiveExpenses: 1,
        expectedLiveSettlements: 1,
        netsBefore: zeroNets,
      }),
    ).toMatchObject({ allowed: false, code: 'VALIDATION_FAILED' });

    // Even when active=0 and liveSettlements=1, archived expenses block clearing
    expect(
      checkClearAllPreconditions({
        activeExpenseCount: 0,
        archivedExpenseCount: 1,
        liveSettlementCount: 1,
        expectedActiveExpenses: 0,
        expectedLiveSettlements: 1,
        netsBefore: unsettledNets,
      }),
    ).toMatchObject({ allowed: false, code: 'VALIDATION_FAILED' });

    // Empty active + empty settlements rejected
    expect(
      checkClearAllPreconditions({
        activeExpenseCount: 0,
        archivedExpenseCount: 0,
        liveSettlementCount: 0,
        expectedActiveExpenses: 0,
        expectedLiveSettlements: 0,
        netsBefore: zeroNets,
      }),
    ).toMatchObject({ allowed: false, code: 'VALIDATION_FAILED' });

    // Unsettled balances with active expenses rejected
    expect(
      checkClearAllPreconditions({
        activeExpenseCount: 1,
        archivedExpenseCount: 0,
        liveSettlementCount: 0,
        expectedActiveExpenses: 1,
        expectedLiveSettlements: 0,
        netsBefore: unsettledNets,
      }),
    ).toMatchObject({ allowed: false, code: 'OUTSTANDING_BALANCE' });

    // Settled active expenses with no archived expenses allowed
    expect(
      checkClearAllPreconditions({
        activeExpenseCount: 2,
        archivedExpenseCount: 0,
        liveSettlementCount: 1,
        expectedActiveExpenses: 2,
        expectedLiveSettlements: 1,
        netsBefore: zeroNets,
      }),
    ).toEqual({ allowed: true });

    // Resetting orphaned settlements (active=0, archived=0, liveSettlements>0) allowed
    expect(
      checkClearAllPreconditions({
        activeExpenseCount: 0,
        archivedExpenseCount: 0,
        liveSettlementCount: 1,
        expectedActiveExpenses: 0,
        expectedLiveSettlements: 1,
        netsBefore: unsettledNets,
      }),
    ).toEqual({ allowed: true });
  });
});
