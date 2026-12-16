import {
  type LedgerExpenseInput,
  computeNetBalances,
  diffNetBalances,
} from '../ledger/net-balances';
import { type MembershipSnapshot, requireActiveMember } from '../policies/group-policies';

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

/**
 * RC-02 (step 2) & RC-04: Precondition checks executed inside the group lock before clearing
 * or resetting settlements. Because archived expenses and archived settlements no longer affect
 * active balances, clearing active expenses is permitted alongside archived records as long as
 * all active balances are settled (₹0.00). Resetting settlements when no active expenses remain
 * still refuses if any archived expenses exist.
 */
export function checkClearAllPreconditions(params: {
  activeExpenseCount: number;
  archivedExpenseCount: number;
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
    if (params.archivedExpenseCount > 0) {
      return {
        allowed: false,
        code: 'VALIDATION_FAILED',
        message: 'Only archived expenses remain. Restore them before resetting leftover settlements.',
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
