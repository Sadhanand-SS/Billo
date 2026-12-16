import { type Paise, toPaise } from '../money/paise';
import type { LedgerExpenseInput, LedgerSettlementInput } from './net-balances';

export type SuggestedTransfer = {
  fromUserId: string;
  toUserId: string;
  amountPaise: Paise;
};

export type PairBalance = {
  debtorUserId: string;
  creditorUserId: string;
  amountPaise: Paise;
};

export type MemberLedgerSummary = {
  userId: string;
  paidPaise: Paise;
  sharePaise: Paise;
  netPaise: Paise;
};

export type GroupLedgerResult = {
  totalSpendingPaise: Paise;
  members: Map<string, MemberLedgerSummary>;
  pairs: PairBalance[];
  suggestions: SuggestedTransfer[];
};

function compareIdsAsc(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * §6.6 Greedy minimum cash flow settlement suggestions.
 * Not guaranteed minimal in general (C-10); UI calls these "Suggested".
 */
export function suggestSettlements(netByUser: ReadonlyMap<string, Paise>): SuggestedTransfer[] {
  const creditors: Array<{ userId: string; amount: number }> = [];
  const debtors: Array<{ userId: string; amount: number }> = [];

  for (const [userId, net] of netByUser.entries()) {
    if (net > 0) {
      creditors.push({ userId, amount: net });
    } else if (net < 0) {
      debtors.push({ userId, amount: -net });
    }
  }

  const pickLargest = (list: Array<{ userId: string; amount: number }>) => {
    list.sort((a, b) => {
      if (b.amount !== a.amount) return b.amount - a.amount;
      return compareIdsAsc(a.userId, b.userId);
    });
    return list[0]!;
  };

  const transfers: SuggestedTransfer[] = [];
  while (creditors.length > 0 && debtors.length > 0) {
    const c = pickLargest(creditors);
    const d = pickLargest(debtors);
    const x = Math.min(c.amount, d.amount);
    transfers.push({
      fromUserId: d.userId,
      toUserId: c.userId,
      amountPaise: toPaise(x),
    });
    c.amount -= x;
    d.amount -= x;
    if (c.amount === 0) {
      creditors.shift();
    }
    if (d.amount === 0) {
      debtors.shift();
    }
  }

  return transfers;
}

/**
 * §6.4 Pure ledger derivation from live expenses and non-void settlements (C-9, INV-4, INV-10).
 */
export function computeLedger(
  memberIds: readonly string[],
  expenses: readonly LedgerExpenseInput[],
  settlements: readonly LedgerSettlementInput[] = [],
): GroupLedgerResult {
  const paid = new Map<string, number>();
  const shares = new Map<string, number>();
  const net = new Map<string, number>();
  const owes = new Map<string, number>();

  const ensureUser = (uid: string) => {
    if (!paid.has(uid)) paid.set(uid, 0);
    if (!shares.has(uid)) shares.set(uid, 0);
    if (!net.has(uid)) net.set(uid, 0);
  };

  for (const uid of memberIds) {
    ensureUser(uid);
  }

  const addOwes = (debtor: string, creditor: string, amount: number) => {
    if (debtor === creditor || amount === 0) return;
    const key = `${debtor}::${creditor}`;
    owes.set(key, (owes.get(key) ?? 0) + amount);
  };

  let totalSpending = 0;

  for (const e of expenses) {
    ensureUser(e.payerUserId);
    totalSpending += e.amountPaise;
    paid.set(e.payerUserId, (paid.get(e.payerUserId) ?? 0) + e.amountPaise);
    net.set(e.payerUserId, (net.get(e.payerUserId) ?? 0) + e.amountPaise);

    for (const s of e.splits) {
      ensureUser(s.userId);
      shares.set(s.userId, (shares.get(s.userId) ?? 0) + s.sharePaise);
      net.set(s.userId, (net.get(s.userId) ?? 0) - s.sharePaise);
      addOwes(s.userId, e.payerUserId, s.sharePaise);
    }
  }

  for (const t of settlements) {
    ensureUser(t.fromUserId);
    ensureUser(t.toUserId);
    net.set(t.fromUserId, (net.get(t.fromUserId) ?? 0) + t.amountPaise);
    net.set(t.toUserId, (net.get(t.toUserId) ?? 0) - t.amountPaise);
    addOwes(t.toUserId, t.fromUserId, t.amountPaise);
  }

  let netSum = 0;
  const members = new Map<string, MemberLedgerSummary>();
  const netPaiseMap = new Map<string, Paise>();

  for (const uid of [...net.keys()].sort(compareIdsAsc)) {
    const n = net.get(uid) ?? 0;
    netSum += n;
    const nPaise = toPaise(n);
    netPaiseMap.set(uid, nPaise);
    members.set(uid, {
      userId: uid,
      paidPaise: toPaise(paid.get(uid) ?? 0),
      sharePaise: toPaise(shares.get(uid) ?? 0),
      netPaise: nPaise,
    });
  }

  if (netSum !== 0) {
    throw new Error(`INV-4 violated: group net balances sum to ${netSum}, expected 0`);
  }

  const allUserIds = [...members.keys()].sort(compareIdsAsc);
  const pairs: PairBalance[] = [];
  for (let i = 0; i < allUserIds.length; i++) {
    for (let j = i + 1; j < allUserIds.length; j++) {
      const a = allUserIds[i]!;
      const b = allUserIds[j]!;
      const ab = owes.get(`${a}::${b}`) ?? 0;
      const ba = owes.get(`${b}::${a}`) ?? 0;
      const diff = ab - ba;
      if (diff > 0) {
        pairs.push({ debtorUserId: a, creditorUserId: b, amountPaise: toPaise(diff) });
      } else if (diff < 0) {
        pairs.push({ debtorUserId: b, creditorUserId: a, amountPaise: toPaise(-diff) });
      }
    }
  }

  return {
    totalSpendingPaise: toPaise(totalSpending),
    members,
    pairs,
    suggestions: suggestSettlements(netPaiseMap),
  };
}
