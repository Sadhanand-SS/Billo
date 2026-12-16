import { isValidCalendarDateString } from '../expenses/date-ist';
import { EXPENSE_CATEGORY_LABELS, type ExpenseCategoryValue } from '../expenses/categories';
import { computeLedger } from '../ledger/compute-ledger';
import type { LedgerExpenseInput, LedgerSettlementInput } from '../ledger/net-balances';
import { type Paise, intDiv, toPaise } from '../money/paise';

export type AnalyticsDatePreset =
  | 'THIS_MONTH'
  | 'LAST_MONTH'
  | 'LAST_3_MONTHS'
  | 'THIS_YEAR'
  | 'ALL_TIME'
  | 'CUSTOM';

export const ANALYTICS_PRESET_LABELS: Record<AnalyticsDatePreset, string> = {
  THIS_MONTH: 'This month',
  LAST_MONTH: 'Last month',
  LAST_3_MONTHS: 'Last 3 months',
  THIS_YEAR: 'This year',
  ALL_TIME: 'All time',
  CUSTOM: 'Custom range',
};

function parseYearMonthDay(dateStr: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateStr.split('-').map((n) => Number.parseInt(n, 10));
  return { year: y!, month: m!, day: d! };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function shiftMonth(year: number, month: number, deltaMonths: number): { year: number; month: number } {
  const zeroIndexed = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.floor(zeroIndexed / 12);
  const nextMonth = ((zeroIndexed % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

/**
 * Resolves FR-ANA-8 date-range presets using Asia/Kolkata calendar date strings.
 */
export function resolveAnalyticsDateRange(
  preset: AnalyticsDatePreset,
  todayIst: string,
  customFrom?: string,
  customTo?: string,
): { fromDate?: string; toDate?: string } {
  const { year, month } = parseYearMonthDay(todayIst);

  switch (preset) {
    case 'ALL_TIME':
      return {};
    case 'THIS_MONTH':
      return {
        fromDate: `${year}-${pad2(month)}-01`,
        toDate: todayIst,
      };
    case 'LAST_MONTH': {
      const prev = shiftMonth(year, month, -1);
      return {
        fromDate: `${prev.year}-${pad2(prev.month)}-01`,
        toDate: `${prev.year}-${pad2(prev.month)}-${pad2(lastDayOfMonth(prev.year, prev.month))}`,
      };
    }
    case 'LAST_3_MONTHS': {
      const start = shiftMonth(year, month, -2);
      return {
        fromDate: `${start.year}-${pad2(start.month)}-01`,
        toDate: todayIst,
      };
    }
    case 'THIS_YEAR':
      return {
        fromDate: `${year}-01-01`,
        toDate: todayIst,
      };
    case 'CUSTOM': {
      const fromOk = customFrom && isValidCalendarDateString(customFrom) ? customFrom : undefined;
      const toOk = customTo && isValidCalendarDateString(customTo) ? customTo : undefined;
      if (fromOk && toOk && fromOk > toOk) {
        return { fromDate: toOk, toDate: fromOk };
      }
      return { fromDate: fromOk, toDate: toOk };
    }
  }
}

export function formatMonthShortLabel(yyyyMm: string): string {
  const [y, m] = yyyyMm.split('-').map((n) => Number.parseInt(n, 10));
  if (!y || !m) return yyyyMm;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    month: 'short',
    year: '2-digit',
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

/**
 * Enumerates contiguous YYYY-MM keys between two inclusive YYYY-MM keys.
 */
export function buildMonthSeries(
  fromDate: string | undefined,
  toDate: string | undefined,
  existingMonthKeys: readonly string[],
): string[] {
  const sortedKeys = [...existingMonthKeys].sort();
  const minMonth = fromDate ? fromDate.slice(0, 7) : sortedKeys[0];
  const maxMonth = toDate ? toDate.slice(0, 7) : sortedKeys[sortedKeys.length - 1];
  if (!minMonth || !maxMonth || minMonth > maxMonth) {
    return sortedKeys;
  }

  const [sy, sm] = minMonth.split('-').map((n) => Number.parseInt(n, 10));
  const [ey, em] = maxMonth.split('-').map((n) => Number.parseInt(n, 10));
  if (!sy || !sm || !ey || !em) return sortedKeys;

  const months: string[] = [];
  let curY = sy;
  let curM = sm;
  let guard = 0;
  while ((curY < ey || (curY === ey && curM <= em)) && guard < 120) {
    months.push(`${curY}-${pad2(curM)}`);
    const next = shiftMonth(curY, curM, 1);
    curY = next.year;
    curM = next.month;
    guard += 1;
  }
  return months;
}

export type AnalyticsExpenseInput = LedgerExpenseInput & {
  id?: string;
  groupId?: string;
  expenseDate: string;
  category: ExpenseCategoryValue;
};

export type AnalyticsSettlementInput = LedgerSettlementInput & {
  id?: string;
  groupId?: string;
  settledOn: string;
};

export type AnalyticsMemberOption = {
  userId: string;
  name: string;
  status?: 'ACTIVE' | 'LEFT' | 'REMOVED';
};

export type AnalyticsFilterCriteria = {
  groupId?: string;
  fromDate?: string;
  toDate?: string;
  memberUserIds?: readonly string[];
  categories?: readonly ExpenseCategoryValue[];
  minAmountPaise?: number;
  maxAmountPaise?: number;
};

export type MonthlyUserAmount = {
  userId: string;
  name: string;
  paidPaise: Paise;
  sharePaise: Paise;
};

export type MonthlyTrendPoint = {
  monthKey: string;
  label: string;
  totalPaise: Paise;
  paidPaise: Paise;
  sharePaise: Paise;
  byUser: MonthlyUserAmount[];
};

export type CategoryBreakdownPoint = {
  category: ExpenseCategoryValue;
  label: string;
  totalPaise: Paise;
  mySharePaise: Paise;
  percentBp: number;
  byUser: MonthlyUserAmount[];
};

export type MemberAnalyticsRow = {
  userId: string;
  name: string;
  paidPaise: Paise;
  sharePaise: Paise;
  paidMinusSharePaise: Paise;
};

export type SettlementPieSlice = {
  key: string;
  label: string;
  amountPaise: Paise;
  percentBp: number;
  kind: 'SETTLED' | 'REMAINING';
};

export type CategoryTimelinePoint = {
  dateKey: string;
  label: string;
  totalPaise: Paise;
  byCategory: Partial<Record<ExpenseCategoryValue, Paise>>;
  byUserShare: Record<string, Paise>;
  byUserPaid: Record<string, Paise>;
};

export type PureAnalyticsSummary = {
  totalSpendingPaise: Paise;
  myPaidPaise: Paise;
  mySharePaise: Paise;
  myPaidMinusSharePaise: Paise;
  monthlyTrend: MonthlyTrendPoint[];
  dailyTrend: MonthlyTrendPoint[];
  categoryTimeline: CategoryTimelinePoint[];
  categoryBreakdown: CategoryBreakdownPoint[];
  memberBreakdown: MemberAnalyticsRow[];
  activeSeriesMembers: AnalyticsMemberOption[];
  settlementSlices: SettlementPieSlice[];
  totalSettledPaise: Paise;
  remainingToSettlePaise: Paise;
};

export function filterExpensesByCriteria<T extends AnalyticsExpenseInput>(
  expenses: readonly T[],
  criteria: AnalyticsFilterCriteria,
): T[] {
  const memberSet =
    criteria.memberUserIds && criteria.memberUserIds.length > 0
      ? new Set(criteria.memberUserIds)
      : null;
  const catSet =
    criteria.categories && criteria.categories.length > 0
      ? new Set(criteria.categories)
      : null;

  return expenses.filter((e) => {
    if (criteria.groupId && e.groupId && e.groupId !== criteria.groupId) return false;
    if (criteria.fromDate && e.expenseDate < criteria.fromDate) return false;
    if (criteria.toDate && e.expenseDate > criteria.toDate) return false;
    if (catSet && !catSet.has(e.category)) return false;
    if (criteria.minAmountPaise !== undefined && e.amountPaise < criteria.minAmountPaise) {
      return false;
    }
    if (criteria.maxAmountPaise !== undefined && e.amountPaise > criteria.maxAmountPaise) {
      return false;
    }
    if (memberSet) {
      const involvesSelected =
        memberSet.has(e.payerUserId) || e.splits.some((s) => memberSet.has(s.userId));
      if (!involvesSelected) return false;
    }
    return true;
  });
}

export function filterSettlementsByCriteria<T extends AnalyticsSettlementInput>(
  settlements: readonly T[],
  criteria: AnalyticsFilterCriteria,
): T[] {
  const memberSet =
    criteria.memberUserIds && criteria.memberUserIds.length > 0
      ? new Set(criteria.memberUserIds)
      : null;

  return settlements.filter((s) => {
    if (criteria.groupId && s.groupId && s.groupId !== criteria.groupId) return false;
    if (criteria.fromDate && s.settledOn < criteria.fromDate) return false;
    if (criteria.toDate && s.settledOn > criteria.toDate) return false;
    if (criteria.minAmountPaise !== undefined && s.amountPaise < criteria.minAmountPaise) {
      return false;
    }
    if (criteria.maxAmountPaise !== undefined && s.amountPaise > criteria.maxAmountPaise) {
      return false;
    }
    if (memberSet) {
      if (!memberSet.has(s.fromUserId) && !memberSet.has(s.toUserId)) return false;
    }
    return true;
  });
}

/**
 * Pure reference analytics calculator (§8.1, §8.2, INV-12) supporting combination filters,
 * dynamic per-user series, category line metrics, and settlement pie data.
 */
export function computePureAnalytics(params: {
  members: readonly AnalyticsMemberOption[];
  expenses: readonly AnalyticsExpenseInput[];
  settlements?: readonly AnalyticsSettlementInput[];
  actorUserId: string;
  fromDate?: string;
  toDate?: string;
  criteria?: AnalyticsFilterCriteria;
}): PureAnalyticsSummary {
  const criteria: AnalyticsFilterCriteria = {
    fromDate: params.fromDate ?? params.criteria?.fromDate,
    toDate: params.toDate ?? params.criteria?.toDate,
    groupId: params.criteria?.groupId,
    memberUserIds: params.criteria?.memberUserIds,
    categories: params.criteria?.categories,
    minAmountPaise: params.criteria?.minAmountPaise,
    maxAmountPaise: params.criteria?.maxAmountPaise,
  };

  const filtered = filterExpensesByCriteria(params.expenses, criteria);
  const filteredSettlements = filterSettlementsByCriteria(params.settlements ?? [], criteria);

  const paidByMember = new Map<string, number>();
  const shareByMember = new Map<string, number>();
  const nameById = new Map<string, string>();
  const memberSelectionSet =
    criteria.memberUserIds && criteria.memberUserIds.length > 0
      ? new Set(criteria.memberUserIds)
      : null;

  for (const m of params.members) {
    nameById.set(m.userId, m.name);
    if (!memberSelectionSet || memberSelectionSet.has(m.userId)) {
      paidByMember.set(m.userId, 0);
      shareByMember.set(m.userId, 0);
    }
  }

  const monthTotals = new Map<
    string,
    {
      total: number;
      paid: number;
      share: number;
      userPaid: Map<string, number>;
      userShare: Map<string, number>;
    }
  >();
  const categoryTotals = new Map<
    ExpenseCategoryValue,
    {
      total: number;
      myShare: number;
      userPaid: Map<string, number>;
      userShare: Map<string, number>;
    }
  >();

  let totalSpending = 0;
  let myPaid = 0;
  let myShare = 0;

  for (const exp of filtered) {
    totalSpending += exp.amountPaise;
    paidByMember.set(exp.payerUserId, (paidByMember.get(exp.payerUserId) ?? 0) + exp.amountPaise);
    if (exp.payerUserId === params.actorUserId) {
      myPaid += exp.amountPaise;
    }

    const monthKey = exp.expenseDate.slice(0, 7);
    const mEntry = monthTotals.get(monthKey) ?? {
      total: 0,
      paid: 0,
      share: 0,
      userPaid: new Map(),
      userShare: new Map(),
    };
    mEntry.total += exp.amountPaise;
    if (exp.payerUserId === params.actorUserId) {
      mEntry.paid += exp.amountPaise;
    }
    mEntry.userPaid.set(exp.payerUserId, (mEntry.userPaid.get(exp.payerUserId) ?? 0) + exp.amountPaise);

    const cEntry = categoryTotals.get(exp.category) ?? {
      total: 0,
      myShare: 0,
      userPaid: new Map(),
      userShare: new Map(),
    };
    cEntry.total += exp.amountPaise;
    cEntry.userPaid.set(exp.payerUserId, (cEntry.userPaid.get(exp.payerUserId) ?? 0) + exp.amountPaise);

    for (const split of exp.splits) {
      shareByMember.set(split.userId, (shareByMember.get(split.userId) ?? 0) + split.sharePaise);
      if (split.userId === params.actorUserId) {
        myShare += split.sharePaise;
        mEntry.share += split.sharePaise;
        cEntry.myShare += split.sharePaise;
      }
      mEntry.userShare.set(split.userId, (mEntry.userShare.get(split.userId) ?? 0) + split.sharePaise);
      cEntry.userShare.set(split.userId, (cEntry.userShare.get(split.userId) ?? 0) + split.sharePaise);
    }

    monthTotals.set(monthKey, mEntry);
    categoryTotals.set(exp.category, cEntry);
  }

  // Dynamic set of users: include everyone matching filter or involved in the filtered expenses
  const seriesMemberIds = [...new Set([...paidByMember.keys(), ...shareByMember.keys()])];
  const activeSeriesMembers: AnalyticsMemberOption[] = seriesMemberIds.map((userId) => ({
    userId,
    name: nameById.get(userId) ?? 'Member',
  }));
  // Keep deterministic order matching params.members first, with currentUserId first if present
  activeSeriesMembers.sort((a, b) => {
    if (a.userId === params.actorUserId) return -1;
    if (b.userId === params.actorUserId) return 1;
    return a.name.localeCompare(b.name);
  });

  const buildUserRows = (uPaid: Map<string, number>, uShare: Map<string, number>): MonthlyUserAmount[] =>
    activeSeriesMembers.map((m) => ({
      userId: m.userId,
      name: m.name,
      paidPaise: toPaise(uPaid.get(m.userId) ?? 0),
      sharePaise: toPaise(uShare.get(m.userId) ?? 0),
    }));

  const monthKeys = buildMonthSeries(criteria.fromDate, criteria.toDate, [...monthTotals.keys()]);
  const monthlyTrend: MonthlyTrendPoint[] = monthKeys.map((monthKey) => {
    const entry = monthTotals.get(monthKey);
    return {
      monthKey,
      label: formatMonthShortLabel(monthKey),
      totalPaise: toPaise(entry?.total ?? 0),
      paidPaise: toPaise(entry?.paid ?? 0),
      sharePaise: toPaise(entry?.share ?? 0),
      byUser: entry
        ? buildUserRows(entry.userPaid, entry.userShare)
        : activeSeriesMembers.map((m) => ({
            userId: m.userId,
            name: m.name,
            paidPaise: toPaise(0),
            sharePaise: toPaise(0),
          })),
    };
  });

  // Daily trend & category timeline (ensures >= 2 points for smooth line graphs even on 1 day)
  const dayBuckets = new Map<
    string,
    {
      total: number;
      paid: number;
      share: number;
      userPaid: Map<string, number>;
      userShare: Map<string, number>;
      byCat: Map<ExpenseCategoryValue, number>;
    }
  >();

  for (const exp of filtered) {
    const dKey = exp.expenseDate;
    const cur = dayBuckets.get(dKey) ?? {
      total: 0,
      paid: 0,
      share: 0,
      userPaid: new Map(),
      userShare: new Map(),
      byCat: new Map(),
    };
    cur.total += exp.amountPaise;
    if (exp.payerUserId === params.actorUserId) cur.paid += exp.amountPaise;
    cur.userPaid.set(exp.payerUserId, (cur.userPaid.get(exp.payerUserId) ?? 0) + exp.amountPaise);
    cur.byCat.set(exp.category, (cur.byCat.get(exp.category) ?? 0) + exp.amountPaise);
    for (const s of exp.splits) {
      if (s.userId === params.actorUserId) cur.share += s.sharePaise;
      cur.userShare.set(s.userId, (cur.userShare.get(s.userId) ?? 0) + s.sharePaise);
    }
    dayBuckets.set(dKey, cur);
  }

  const formatShortDay = (yyyyMmDd: string): string => {
    const { year, month, day } = parseYearMonthDay(yyyyMmDd);
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
    }).format(new Date(Date.UTC(year, month - 1, day)));
  };

  const sortedDays = [...dayBuckets.keys()].sort();
  if (sortedDays.length === 1) {
    const only = sortedDays[0]!;
    const monthStart = `${only.slice(0, 7)}-01`;
    const anchor =
      monthStart < only
        ? monthStart
        : (() => {
            const { year, month, day } = parseYearMonthDay(only);
            const prev = new Date(Date.UTC(year, month - 1, day - 1));
            return prev.toISOString().slice(0, 10);
          })();
    dayBuckets.set(anchor, {
      total: 0,
      paid: 0,
      share: 0,
      userPaid: new Map(),
      userShare: new Map(),
      byCat: new Map(),
    });
    sortedDays.unshift(anchor);
  }

  const dailyTrend: MonthlyTrendPoint[] = sortedDays.map((dKey) => {
    const entry = dayBuckets.get(dKey)!;
    return {
      monthKey: dKey,
      label: formatShortDay(dKey),
      totalPaise: toPaise(entry.total),
      paidPaise: toPaise(entry.paid),
      sharePaise: toPaise(entry.share),
      byUser: buildUserRows(entry.userPaid, entry.userShare),
    };
  });

  const categoryTimeline: CategoryTimelinePoint[] = sortedDays.map((dKey) => {
    const entry = dayBuckets.get(dKey)!;
    const byCategory: Partial<Record<ExpenseCategoryValue, Paise>> = {};
    for (const [cat, val] of entry.byCat.entries()) {
      byCategory[cat] = toPaise(val);
    }
    const byUserShare: Record<string, Paise> = {};
    const byUserPaid: Record<string, Paise> = {};
    for (const m of activeSeriesMembers) {
      byUserShare[m.userId] = toPaise(entry.userShare.get(m.userId) ?? 0);
      byUserPaid[m.userId] = toPaise(entry.userPaid.get(m.userId) ?? 0);
    }
    return {
      dateKey: dKey,
      label: formatShortDay(dKey),
      totalPaise: toPaise(entry.total),
      byCategory,
      byUserShare,
      byUserPaid,
    };
  });

  const categoryBreakdown: CategoryBreakdownPoint[] = [...categoryTotals.entries()]
    .sort((a, b) => b[1].total - a[1].total)
    .map(([category, val]) => ({
      category,
      label: EXPENSE_CATEGORY_LABELS[category],
      totalPaise: toPaise(val.total),
      mySharePaise: toPaise(val.myShare),
      percentBp: totalSpending > 0 ? intDiv(val.total * 10_000, totalSpending) : 0,
      byUser: buildUserRows(val.userPaid, val.userShare),
    }));

  const memberIds = new Set([...paidByMember.keys(), ...shareByMember.keys()]);
  const memberBreakdown: MemberAnalyticsRow[] = [...memberIds]
    .map((userId) => {
      const paid = paidByMember.get(userId) ?? 0;
      const share = shareByMember.get(userId) ?? 0;
      return {
        userId,
        name: nameById.get(userId) ?? 'Member',
        paidPaise: toPaise(paid),
        sharePaise: toPaise(share),
        paidMinusSharePaise: toPaise(paid - share),
      };
    })
    .sort((a, b) => b.paidPaise - a.paidPaise || b.sharePaise - a.sharePaise || a.name.localeCompare(b.name));

  // Settlements Pie data: group settled repayments by pair + remaining unresolved net to settle
  const pairSettled = new Map<string, { label: string; amount: number }>();
  let totalSettled = 0;
  for (const s of filteredSettlements) {
    totalSettled += s.amountPaise;
    const key = `${s.fromUserId}->${s.toUserId}`;
    const cur = pairSettled.get(key) ?? {
      label: `${nameById.get(s.fromUserId) ?? 'Member'} → ${nameById.get(s.toUserId) ?? 'Member'}`,
      amount: 0,
    };
    cur.amount += s.amountPaise;
    pairSettled.set(key, cur);
  }

  // RC-10 (A-14): Outstanding balance is an all-time ledger figure, scoped only by groupId
  const inGroup = (groupId: string | undefined) =>
    !criteria.groupId || groupId === criteria.groupId;
  const ledgerExpenses = params.expenses.filter((e) => inGroup(e.groupId));
  const ledgerSettlements = (params.settlements ?? []).filter((s) => inGroup(s.groupId));

  const expensesByGroup = new Map<string, AnalyticsExpenseInput[]>();
  for (const e of ledgerExpenses) {
    const gid = e.groupId ?? '__single__';
    const arr = expensesByGroup.get(gid) ?? [];
    arr.push(e);
    expensesByGroup.set(gid, arr);
  }
  const settlementsByGroup = new Map<string, AnalyticsSettlementInput[]>();
  for (const s of ledgerSettlements) {
    const gid = s.groupId ?? '__single__';
    const arr = settlementsByGroup.get(gid) ?? [];
    arr.push(s);
    settlementsByGroup.set(gid, arr);
  }

  let remainingToSettle = 0;
  const allGids = new Set([...expensesByGroup.keys(), ...settlementsByGroup.keys()]);
  for (const gid of allGids) {
    const ledger = computeLedger(
      params.members.map((m) => m.userId),
      expensesByGroup.get(gid) ?? [],
      settlementsByGroup.get(gid) ?? [],
    );
    for (const s of ledger.suggestions) {
      remainingToSettle += s.amountPaise;
    }
  }

  const pieDenom = totalSettled + remainingToSettle;
  const settlementSlices: SettlementPieSlice[] = [
    ...[...pairSettled.entries()]
      .sort((a, b) => b[1].amount - a[1].amount)
      .map(([key, val]) => ({
        key,
        label: val.label,
        amountPaise: toPaise(val.amount),
        percentBp: pieDenom > 0 ? intDiv(val.amount * 10_000, pieDenom) : 0,
        kind: 'SETTLED' as const,
      })),
    ...(remainingToSettle > 0
      ? [
          {
            key: '__remaining__',
            label: 'Outstanding now (all time)',
            amountPaise: toPaise(remainingToSettle),
            percentBp: pieDenom > 0 ? intDiv(remainingToSettle * 10_000, pieDenom) : 0,
            kind: 'REMAINING' as const,
          },
        ]
      : []),
  ];

  return {
    totalSpendingPaise: toPaise(totalSpending),
    myPaidPaise: toPaise(myPaid),
    mySharePaise: toPaise(myShare),
    myPaidMinusSharePaise: toPaise(myPaid - myShare),
    monthlyTrend,
    dailyTrend,
    categoryTimeline,
    categoryBreakdown,
    memberBreakdown,
    activeSeriesMembers,
    settlementSlices,
    totalSettledPaise: toPaise(totalSettled),
    remainingToSettlePaise: toPaise(remainingToSettle),
  };
}
