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
  partitionArchivedSettlementsByArchiveBatch,
  partitionArchivedSettlementsByContext,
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

  it('RC-02 step 2 & RC-04: clear-all preconditions handle stale counts, settled active+archived groups, reset checks, and unsettled nets', () => {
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
        archivedSettlementCount: 0,
        hasOrphanedArchivedSettlements: false,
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
        archivedSettlementCount: 0,
        hasOrphanedArchivedSettlements: false,
        liveSettlementCount: 2,
        expectedActiveExpenses: 1,
        expectedLiveSettlements: 1,
        netsBefore: zeroNets,
      }),
    ).toMatchObject({ allowed: false, code: 'STALE_VERSION' });

    // RC-02 step 2: Settled active expenses MAY be cleared even when archived expenses exist
    // (as long as archived expenses account for any archived settlements)
    expect(
      checkClearAllPreconditions({
        activeExpenseCount: 1,
        archivedExpenseCount: 1,
        archivedSettlementCount: 1,
        hasOrphanedArchivedSettlements: false,
        liveSettlementCount: 1,
        expectedActiveExpenses: 1,
        expectedLiveSettlements: 1,
        netsBefore: zeroNets,
      }),
    ).toEqual({ allowed: true });

    // Refuses when orphaned archived settlements exist even if archivedExpenseCount === 0
    expect(
      checkClearAllPreconditions({
        activeExpenseCount: 1,
        archivedExpenseCount: 0,
        archivedSettlementCount: 1,
        hasOrphanedArchivedSettlements: true,
        liveSettlementCount: 1,
        expectedActiveExpenses: 1,
        expectedLiveSettlements: 1,
        netsBefore: zeroNets,
      }),
    ).toMatchObject({ allowed: false, code: 'VALIDATION_FAILED' });

    // When only archived expenses or archived settlements remain (active=0), resetting settlements is refused
    expect(
      checkClearAllPreconditions({
        activeExpenseCount: 0,
        archivedExpenseCount: 1,
        archivedSettlementCount: 0,
        hasOrphanedArchivedSettlements: false,
        liveSettlementCount: 1,
        expectedActiveExpenses: 0,
        expectedLiveSettlements: 1,
        netsBefore: unsettledNets,
      }),
    ).toMatchObject({ allowed: false, code: 'VALIDATION_FAILED' });

    expect(
      checkClearAllPreconditions({
        activeExpenseCount: 0,
        archivedExpenseCount: 0,
        archivedSettlementCount: 1,
        hasOrphanedArchivedSettlements: true,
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
        archivedSettlementCount: 0,
        hasOrphanedArchivedSettlements: false,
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
        archivedSettlementCount: 0,
        hasOrphanedArchivedSettlements: false,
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
        archivedSettlementCount: 0,
        hasOrphanedArchivedSettlements: false,
        liveSettlementCount: 1,
        expectedActiveExpenses: 2,
        expectedLiveSettlements: 1,
        netsBefore: zeroNets,
      }),
    ).toEqual({ allowed: true });

    // Resetting orphaned live settlements (active=0, archived=0, liveSettlements>0) allowed
    expect(
      checkClearAllPreconditions({
        activeExpenseCount: 0,
        archivedExpenseCount: 0,
        archivedSettlementCount: 0,
        hasOrphanedArchivedSettlements: false,
        liveSettlementCount: 1,
        expectedActiveExpenses: 0,
        expectedLiveSettlements: 1,
        netsBefore: unsettledNets,
      }),
    ).toEqual({ allowed: true });
  });

  it('partitions archived settlements into restorable vs orphaned based on live + archived debt context', () => {
    const s1 = { id: 's1', fromUserId: 'bharat', toUserId: 'asha', amountPaise: 50_000 };
    const s2 = { id: 's2', fromUserId: 'bharat', toUserId: 'asha', amountPaise: 50_000 };

    // Restorable when E1 is still unpaid
    expect(
      partitionArchivedSettlementsByContext({
        baseExpenses: [e1Baseline],
        baseSettlements: [],
        archivedSettlements: [s1],
      }),
    ).toEqual({ restorable: [s1], orphaned: [] });

    // Orphaned when E1 was already settled by live S2
    expect(
      partitionArchivedSettlementsByContext({
        baseExpenses: [e1Baseline],
        baseSettlements: [s1Settlement],
        archivedSettlements: [s1],
      }),
    ).toEqual({ restorable: [], orphaned: [s1] });

    // Orphaned when E1 was soft-deleted / absent
    expect(
      partitionArchivedSettlementsByContext({
        baseExpenses: [],
        baseSettlements: [],
        archivedSettlements: [s1],
      }),
    ).toEqual({ restorable: [], orphaned: [s1] });

    // Multi-settlement capacity: only the first ₹500 settlement fits E1; second is orphaned
    expect(
      partitionArchivedSettlementsByContext({
        baseExpenses: [e1Baseline],
        baseSettlements: [],
        archivedSettlements: [s1, s2],
      }),
    ).toEqual({ restorable: [s1], orphaned: [s2] });
  });

  it('partitions by archiveBatchId strictly excluding unrelated E3 and reverse live settlements', () => {
    const s1 = {
      id: 's1',
      archiveBatchId: 'batch-1',
      fromUserId: 'bharat',
      toUserId: 'asha',
      amountPaise: 50_000,
    };
    const sNull = {
      id: 's-null',
      archiveBatchId: null,
      fromUserId: 'bharat',
      toUserId: 'asha',
      amountPaise: 50_000,
    };
    const s3 = {
      id: 's3',
      archiveBatchId: 'batch-2',
      fromUserId: 'bharat',
      toUserId: 'asha',
      amountPaise: 50_000,
    };

    // Unrelated E3 (batch null or batch-2) must never justify batch-1 S1
    expect(
      partitionArchivedSettlementsByArchiveBatch({
        cohortExpenses: [{ ...e1Baseline, archiveBatchId: 'batch-2' }],
        allGroupExpenses: [e1Baseline],
        liveSettlements: [],
        archivedSettlements: [s1, sNull],
      }),
    ).toEqual({ restorable: [], orphaned: [s1, sNull] });

    // Batch-1 settled by S2 + reverse S3 + unrelated E3 -> S3 must not cancel S2; S1 still voided
    const sReverse: LedgerSettlementInput = {
      fromUserId: 'asha',
      toUserId: 'bharat',
      amountPaise: 50_000,
    };
    expect(
      partitionArchivedSettlementsByArchiveBatch({
        cohortExpenses: [{ ...e1Baseline, archiveBatchId: 'batch-1' }],
        allGroupExpenses: [e1Baseline, e1Baseline],
        liveSettlements: [s1Settlement, sReverse],
        archivedSettlements: [s1],
      }),
    ).toEqual({ restorable: [], orphaned: [s1] });

    // Multi-batch isolation: batch-1 orphaned (E1 gone), batch-2 (E3 + S3) restored cleanly
    expect(
      partitionArchivedSettlementsByArchiveBatch({
        cohortExpenses: [{ ...e1Baseline, archiveBatchId: 'batch-2' }],
        allGroupExpenses: [e1Baseline],
        liveSettlements: [],
        archivedSettlements: [s1, s3],
      }),
    ).toEqual({ restorable: [s3], orphaned: [s1] });

    // 3-party simplified settlement: B1 (Asha/Bharat) -> Chitra paid Asha -> Bharat settled Chitra
    // Live nets are {0, 0, 0}; S1 (Bharat -> Asha) must NOT re-activate and flip Asha negative
    const eChitra: LedgerExpenseInput = {
      payerUserId: 'chitra',
      amountPaise: 100_000,
      splits: [
        { userId: 'asha', sharePaise: 50_000 },
        { userId: 'chitra', sharePaise: 50_000 },
      ],
    };
    const sBharatToChitra: LedgerSettlementInput = {
      fromUserId: 'bharat',
      toUserId: 'chitra',
      amountPaise: 50_000,
    };
    expect(
      partitionArchivedSettlementsByArchiveBatch({
        cohortExpenses: [{ ...e1Baseline, archiveBatchId: 'batch-1' }],
        allGroupExpenses: [e1Baseline, eChitra],
        liveSettlements: [sBharatToChitra],
        archivedSettlements: [s1],
      }),
    ).toEqual({ restorable: [], orphaned: [s1] });

    // Partial settlements + odd-paise 3-way split rounding: ₹100.00 / 3 -> partial live payment leaves exact remainder
    const eOddThird: LedgerExpenseInput = {
      payerUserId: 'asha',
      amountPaise: 10_000,
      splits: [
        { userId: 'asha', sharePaise: 3_334 },
        { userId: 'bharat', sharePaise: 3_333 },
        { userId: 'chitra', sharePaise: 3_333 },
      ],
    };
    const sB1 = {
      id: 'sb1',
      archiveBatchId: 'batch-odd',
      fromUserId: 'bharat',
      toUserId: 'asha',
      amountPaise: 2_000,
    };
    const sB2 = {
      id: 'sb2',
      archiveBatchId: 'batch-odd',
      fromUserId: 'bharat',
      toUserId: 'asha',
      amountPaise: 1_333,
    };
    expect(
      partitionArchivedSettlementsByArchiveBatch({
        cohortExpenses: [{ ...eOddThird, archiveBatchId: 'batch-odd' }],
        allGroupExpenses: [eOddThird],
        liveSettlements: [{ fromUserId: 'bharat', toUserId: 'asha', amountPaise: 1_333 }],
        archivedSettlements: [sB1, sB2],
      }),
    ).toEqual({ restorable: [sB1], orphaned: [sB2] });
  });
});
