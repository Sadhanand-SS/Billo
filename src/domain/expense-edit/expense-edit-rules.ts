import {
  type LedgerExpenseInput,
  type LedgerSettlementInput,
  computeNetBalances,
  diffNetBalances,
} from '../ledger/net-balances';
import { type MembershipSnapshot, requireActiveMember } from '../policies/group-policies';
import { toPaise } from '../money/paise';
import { maxSettlementAllowedPaise } from '../settlement/settlement-rules';

export type ExpenseEditDecision =
  | { allowed: true }
  | {
      allowed: false;
      code: 'NOT_A_MEMBER' | 'GROUP_ARCHIVED' | 'FORMER_MEMBER_AFFECTED';
      message: string;
    };

/**
 * OD-2a (DR-006 / C-23): Any active member of a non-archived group may edit or delete an expense.
 */
export function canEditExpense(
  actor: MembershipSnapshot | null | undefined,
  groupArchived: boolean,
): ExpenseEditDecision {
  const activeCheck = requireActiveMember(actor);
  if (!activeCheck.allowed) {
    return activeCheck;
  }
  if (groupArchived) {
    return {
      allowed: false,
      code: 'GROUP_ARCHIVED',
      message: 'Archived groups are read-only.',
    };
  }
  return { allowed: true };
}

function paidAmountFor(expense: LedgerExpenseInput | null, userId: string): number {
  if (!expense) return 0;
  return expense.payerUserId === userId ? expense.amountPaise : 0;
}

function shareAmountFor(expense: LedgerExpenseInput | null, userId: string): number {
  if (!expense) return 0;
  return expense.splits.find((s) => s.userId === userId)?.sharePaise ?? 0;
}

/**
 * INV-11 (§7.2, X5): For any non-active (LEFT or REMOVED) member appearing on either the
 * old or new expense, their paid amount and split share must remain unchanged.
 */
export function checkFormerMemberInvariant(params: {
  oldExpense: LedgerExpenseInput;
  newExpense: LedgerExpenseInput | null;
  activeMemberIds: ReadonlySet<string>;
  nameById?: ReadonlyMap<string, string>;
}): ExpenseEditDecision {
  const touchedUsers = new Set<string>([
    params.oldExpense.payerUserId,
    ...params.oldExpense.splits.map((s) => s.userId),
  ]);
  if (params.newExpense) {
    touchedUsers.add(params.newExpense.payerUserId);
    for (const s of params.newExpense.splits) {
      touchedUsers.add(s.userId);
    }
  }

  for (const userId of touchedUsers) {
    if (params.activeMemberIds.has(userId)) {
      continue;
    }
    const oldPaid = paidAmountFor(params.oldExpense, userId);
    const newPaid = paidAmountFor(params.newExpense, userId);
    const oldShare = shareAmountFor(params.oldExpense, userId);
    const newShare = shareAmountFor(params.newExpense, userId);

    if (oldPaid !== newPaid || oldShare !== newShare) {
      const displayName = params.nameById?.get(userId) ?? 'A former member';
      return {
        allowed: false,
        code: 'FORMER_MEMBER_AFFECTED',
        message: `${displayName} has left the group, so their paid amount and share on this expense cannot change. Re-invite them to change amounts or splits.`,
      };
    }
  }

  return { allowed: true };
}

/**
 * Pure client/domain preview of the net-balance delta caused by editing or deleting one expense (§7.3).
 * Returns { userId -> deltaPaise } for non-zero deltas only; guaranteed to sum to 0 (INV-4).
 */
export function computeExpenseEffectDelta(params: {
  oldExpense: LedgerExpenseInput;
  newExpense: LedgerExpenseInput | null;
}): Record<string, number> {
  const before = computeNetBalances([params.oldExpense]);
  const after = computeNetBalances(params.newExpense ? [params.newExpense] : []);
  return diffNetBalances(before, after);
}

export type ClearAllPreconditionDecision =
  | { allowed: true }
  | {
      allowed: false;
      code: 'STALE_VERSION' | 'VALIDATION_FAILED' | 'OUTSTANDING_BALANCE';
      message: string;
    };

export type ArchivedSettlementPartition<T extends LedgerSettlementInput> = {
  restorable: T[];
  orphaned: T[];
};

export type BatchArchivedExpenseInput = LedgerExpenseInput & {
  archiveBatchId: string | null;
};

export type BatchArchivedSettlementInput = LedgerSettlementInput & {
  archiveBatchId: string | null;
};

/**
 * Classifies archived settlements into `restorable` vs `orphaned` against a single
 * set of backing expenses (`baseExpenses`) minus `baseSettlements`.
 */
export function partitionArchivedSettlementsByContext<T extends LedgerSettlementInput>(params: {
  baseExpenses: readonly LedgerExpenseInput[];
  baseSettlements: readonly LedgerSettlementInput[];
  archivedSettlements: readonly T[];
}): ArchivedSettlementPartition<T> {
  const runningNets = new Map(computeNetBalances(params.baseExpenses, params.baseSettlements));
  const restorable: T[] = [];
  const orphaned: T[] = [];

  for (const s of params.archivedSettlements) {
    const payerNet = runningNets.get(s.fromUserId) ?? 0;
    const payeeNet = runningNets.get(s.toUserId) ?? 0;
    const maxAllowed = maxSettlementAllowedPaise(toPaise(payerNet), toPaise(payeeNet));

    if (s.amountPaise > 0 && maxAllowed >= s.amountPaise) {
      restorable.push(s);
      runningNets.set(s.fromUserId, toPaise(payerNet + s.amountPaise));
      runningNets.set(s.toUserId, toPaise(payeeNet - s.amountPaise));
    } else {
      orphaned.push(s);
    }
  }

  return { restorable, orphaned };
}

/**
 * Conservative batch-isolated restoration rule:
 * 1) Only unmodified, non-deleted expenses sharing an archived settlement's `archiveBatchId`
 *    (`cohortExpenses`) can justify restoring that settlement, excluding unrelated post-archive
 *    expenses (`E3`). Within each batch, `liveSettlements` reduce remaining debt clamped in their
 *    own direction (`maxSettlementAllowedPaise`) so reverse settlements (`S3`) cannot cancel `S2`.
 * 2) In addition, the combined post-restore group ledger (`allGroupExpenses` minus `liveSettlements`)
 *    must STILL have sufficient debt in `fromUserId -> toUserId` (`Math.min(batchCap, liveCap)`),
 *    preventing simplified multi-party settlements (e.g. `Bharat -> Chitra`) from leaving stale
 *    pairwise debt in `B1` that would flip or overpay member balances on restore.
 */
export function partitionArchivedSettlementsByArchiveBatch<
  T extends BatchArchivedSettlementInput,
>(params: {
  cohortExpenses: readonly BatchArchivedExpenseInput[];
  allGroupExpenses: readonly LedgerExpenseInput[];
  liveSettlements: readonly LedgerSettlementInput[];
  archivedSettlements: readonly T[];
}): ArchivedSettlementPartition<T> {
  const expensesByBatch = new Map<string, LedgerExpenseInput[]>();
  for (const exp of params.cohortExpenses) {
    if (!exp.archiveBatchId) continue;
    const list = expensesByBatch.get(exp.archiveBatchId);
    if (list) {
      list.push(exp);
    } else {
      expensesByBatch.set(exp.archiveBatchId, [exp]);
    }
  }

  const runningNetsByBatch = new Map<string, Map<string, ReturnType<typeof toPaise>>>();
  for (const s of params.archivedSettlements) {
    if (!s.archiveBatchId || runningNetsByBatch.has(s.archiveBatchId)) continue;
    const batchExpenses = expensesByBatch.get(s.archiveBatchId) ?? [];
    const batchNets = new Map(computeNetBalances(batchExpenses, []));

    for (const ls of params.liveSettlements) {
      const payerNet = batchNets.get(ls.fromUserId) ?? toPaise(0);
      const payeeNet = batchNets.get(ls.toUserId) ?? toPaise(0);
      const cap = maxSettlementAllowedPaise(payerNet, payeeNet);
      const applied = Math.min(ls.amountPaise, cap);
      if (applied > 0) {
        batchNets.set(ls.fromUserId, toPaise(payerNet + applied));
        batchNets.set(ls.toUserId, toPaise(payeeNet - applied));
      }
    }

    runningNetsByBatch.set(s.archiveBatchId, batchNets);
  }

  const liveGroupNets = new Map(
    computeNetBalances(params.allGroupExpenses, params.liveSettlements),
  );

  const restorable: T[] = [];
  const orphaned: T[] = [];

  for (const s of params.archivedSettlements) {
    if (!s.archiveBatchId) {
      orphaned.push(s);
      continue;
    }
    const batchNets = runningNetsByBatch.get(s.archiveBatchId);
    if (!batchNets) {
      orphaned.push(s);
      continue;
    }

    const batchPayerNet = batchNets.get(s.fromUserId) ?? toPaise(0);
    const batchPayeeNet = batchNets.get(s.toUserId) ?? toPaise(0);
    const batchCap = maxSettlementAllowedPaise(batchPayerNet, batchPayeeNet);

    const livePayerNet = liveGroupNets.get(s.fromUserId) ?? toPaise(0);
    const livePayeeNet = liveGroupNets.get(s.toUserId) ?? toPaise(0);
    const liveCap = maxSettlementAllowedPaise(livePayerNet, livePayeeNet);

    const effectiveCap = Math.min(batchCap, liveCap);

    if (s.amountPaise > 0 && effectiveCap >= s.amountPaise) {
      restorable.push(s);
      batchNets.set(s.fromUserId, toPaise(batchPayerNet + s.amountPaise));
      batchNets.set(s.toUserId, toPaise(batchPayeeNet - s.amountPaise));
      liveGroupNets.set(s.fromUserId, toPaise(livePayerNet + s.amountPaise));
      liveGroupNets.set(s.toUserId, toPaise(livePayeeNet - s.amountPaise));
    } else {
      orphaned.push(s);
    }
  }

  return { restorable, orphaned };
}

/**
 * RC-02 (step 2) & RC-04: Precondition checks executed inside the group lock before clearing
 * or resetting settlements. Archived records are tolerated alongside settled active expenses
 * ONLY when archived expenses themselves account for every archived settlement. When orphaned
 * archived settlements exist (including when `archivedExpenseCount === 0`), Clear All / Reset
 * refuses so orphaned settlements are resolved through Restore all first.
 */
export function checkClearAllPreconditions(params: {
  activeExpenseCount: number;
  archivedExpenseCount: number;
  archivedSettlementCount: number;
  hasOrphanedArchivedSettlements: boolean;
  liveSettlementCount: number;
  expectedActiveExpenses: number;
  expectedLiveSettlements: number;
  netsBefore: ReadonlyMap<string, number>;
}): ClearAllPreconditionDecision {
  if (
    params.activeExpenseCount !== params.expectedActiveExpenses ||
    params.liveSettlementCount !== params.expectedLiveSettlements
  ) {
    return {
      allowed: false,
      code: 'STALE_VERSION',
      message: 'This group changed while you were reading. Check the new totals and try again.',
    };
  }

  if (params.activeExpenseCount === 0) {
    if (params.archivedExpenseCount > 0 || params.archivedSettlementCount > 0) {
      return {
        allowed: false,
        code: 'VALIDATION_FAILED',
        message:
          'Archived expenses or settlements remain. Run Restore all before resetting leftover settlements.',
      };
    }
    if (params.liveSettlementCount === 0) {
      return {
        allowed: false,
        code: 'VALIDATION_FAILED',
        message: 'There are no active expenses or settlements to clear.',
      };
    }
    return { allowed: true };
  }

  if (params.hasOrphanedArchivedSettlements) {
    return {
      allowed: false,
      code: 'VALIDATION_FAILED',
      message:
        'Archived settlements remain without matching archived expenses. Run Restore all to resolve them before clearing.',
    };
  }

  const hasUnsettledBalances = Array.from(params.netsBefore.values()).some((net) => net !== 0);
  if (hasUnsettledBalances) {
    return {
      allowed: false,
      code: 'OUTSTANDING_BALANCE',
      message: 'Settle all outstanding group balances (₹0.00) before clearing expenses.',
    };
  }

  return { allowed: true };
}
