import { type Paise, toPaise } from '../money/paise';

export type LedgerExpenseInput = {
  payerUserId: string;
  amountPaise: number;
  splits: readonly { userId: string; sharePaise: number }[];
};

export type LedgerSettlementInput = {
  fromUserId: string;
  toUserId: string;
  amountPaise: number;
};

/**
 * Pure net-balance calculation (§6.4, INV-4, INV-10).
 * Positive net means the member is owed money; negative means they owe.
 */
export function computeNetBalances(
  expenses: readonly LedgerExpenseInput[],
  settlements: readonly LedgerSettlementInput[] = [],
): Map<string, Paise> {
  const raw = new Map<string, number>();

  const add = (userId: string, delta: number) => {
    raw.set(userId, (raw.get(userId) ?? 0) + delta);
  };

  for (const e of expenses) {
    add(e.payerUserId, e.amountPaise);
    for (const s of e.splits) {
      add(s.userId, -s.sharePaise);
    }
  }

  for (const t of settlements) {
    add(t.fromUserId, t.amountPaise);
    add(t.toUserId, -t.amountPaise);
  }

  let total = 0;
  const result = new Map<string, Paise>();
  for (const [userId, value] of raw.entries()) {
    total += value;
    result.set(userId, toPaise(value));
  }

  if (total !== 0) {
    throw new Error(`INV-4 violated: group net balances sum to ${total}, expected 0`);
  }

  return result;
}

export function diffNetBalances(
  before: ReadonlyMap<string, Paise>,
  after: ReadonlyMap<string, Paise>,
): Record<string, number> {
  const keys = new Set([...before.keys(), ...after.keys()]);
  const deltas: Record<string, number> = {};
  for (const userId of keys) {
    const delta = (after.get(userId) ?? 0) - (before.get(userId) ?? 0);
    if (delta !== 0) {
      deltas[userId] = delta;
    }
  }
  return deltas;
}
