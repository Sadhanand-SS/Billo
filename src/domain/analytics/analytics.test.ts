import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { EXPENSE_CATEGORIES } from '../expenses/categories';
import { toPaise } from '../money/paise';
import { computeEqualSplit } from '../splits/split-engine';
import {
  buildMonthSeries,
  computePureAnalytics,
  resolveAnalyticsDateRange,
} from './analytics';

describe('Phase 8 Analytics domain (§8.1, §8.2, INV-12)', () => {
  it('matches the Goa Trip analytics golden fixture (§8.2)', () => {
    const members = [
      { userId: 'asha', name: 'Asha' },
      { userId: 'bharat', name: 'Bharat' },
      { userId: 'chitra', name: 'Chitra' },
      { userId: 'dev', name: 'Dev' },
    ];
    const expenses = [
      {
        payerUserId: 'asha',
        amountPaise: 100_000,
        expenseDate: '2026-03-10',
        category: 'FOOD_AND_DRINKS' as const,
        splits: [
          { userId: 'asha', sharePaise: 33_334 },
          { userId: 'bharat', sharePaise: 33_333 },
          { userId: 'chitra', sharePaise: 33_333 },
        ],
      },
      {
        payerUserId: 'bharat',
        amountPaise: 300_000,
        expenseDate: '2026-03-15',
        category: 'STAY' as const,
        splits: [
          { userId: 'asha', sharePaise: 75_000 },
          { userId: 'bharat', sharePaise: 75_000 },
          { userId: 'chitra', sharePaise: 75_000 },
          { userId: 'dev', sharePaise: 75_000 },
        ],
      },
      {
        payerUserId: 'chitra',
        amountPaise: 60_000,
        expenseDate: '2026-03-31',
        category: 'TRANSPORT' as const,
        splits: [
          { userId: 'asha', sharePaise: 10_000 },
          { userId: 'dev', sharePaise: 50_000 },
        ],
      },
    ];

    const report = computePureAnalytics({
      members,
      expenses,
      actorUserId: 'asha',
    });

    expect(report.totalSpendingPaise).toBe(460_000);
    expect(report.memberBreakdown).toEqual([
      { userId: 'bharat', name: 'Bharat', paidPaise: 300_000, sharePaise: 108_333, paidMinusSharePaise: 191_667 },
      { userId: 'asha', name: 'Asha', paidPaise: 100_000, sharePaise: 118_334, paidMinusSharePaise: -18_334 },
      { userId: 'chitra', name: 'Chitra', paidPaise: 60_000, sharePaise: 108_333, paidMinusSharePaise: -48_333 },
      { userId: 'dev', name: 'Dev', paidPaise: 0, sharePaise: 125_000, paidMinusSharePaise: -125_000 },
    ]);

    expect(report.categoryBreakdown.map((c) => [c.category, c.totalPaise])).toEqual([
      ['STAY', 300_000],
      ['FOOD_AND_DRINKS', 100_000],
      ['TRANSPORT', 60_000],
    ]);

    // 31 March always stays in March (§8.3 AC)
    expect(report.monthlyTrend).toHaveLength(1);
    expect(report.monthlyTrend[0]?.monthKey).toBe('2026-03');
    expect(report.monthlyTrend[0]?.totalPaise).toBe(460_000);
    expect(report.monthlyTrend[0]?.byUser).toHaveLength(4);
  });

  it('supports combination filters (who, categories, amount range, dates) and settlement pie', () => {
    const members = [
      { userId: 'asha', name: 'Asha' },
      { userId: 'bharat', name: 'Bharat' },
      { userId: 'chitra', name: 'Chitra' },
    ];
    const expenses = [
      {
        groupId: 'g1',
        payerUserId: 'asha',
        amountPaise: 50_000,
        expenseDate: '2026-12-01',
        category: 'FOOD_AND_DRINKS' as const,
        splits: [
          { userId: 'asha', sharePaise: 25_000 },
          { userId: 'bharat', sharePaise: 25_000 },
        ],
      },
      {
        groupId: 'g1',
        payerUserId: 'chitra',
        amountPaise: 150_000,
        expenseDate: '2026-12-10',
        category: 'STAY' as const,
        splits: [
          { userId: 'asha', sharePaise: 75_000 },
          { userId: 'chitra', sharePaise: 75_000 },
        ],
      },
    ];
    const settlements = [
      {
        groupId: 'g1',
        fromUserId: 'bharat',
        toUserId: 'asha',
        amountPaise: 20_000,
        settledOn: '2026-12-12',
      },
    ];

    const combo = computePureAnalytics({
      members,
      expenses,
      settlements,
      actorUserId: 'asha',
      criteria: {
        memberUserIds: ['asha', 'bharat'],
        categories: ['FOOD_AND_DRINKS'],
        minAmountPaise: 10_000,
        maxAmountPaise: 100_000,
      },
    });

    expect(combo.totalSpendingPaise).toBe(50_000);
    expect(combo.activeSeriesMembers.map((m) => m.userId)).toEqual(['asha', 'bharat']);
    expect(combo.totalSettledPaise).toBe(20_000);
    expect(combo.remainingToSettlePaise).toBe(5_000);
    expect(combo.settlementSlices.map((s) => [s.kind, s.amountPaise])).toEqual([
      ['SETTLED', 20_000],
      ['REMAINING', 5_000],
    ]);
  });

  it('fills zero-expense months and resolves FR-ANA-8 presets cleanly', () => {
    expect(resolveAnalyticsDateRange('THIS_MONTH', '2026-12-15')).toEqual({
      fromDate: '2026-12-01',
      toDate: '2026-12-15',
    });
    expect(resolveAnalyticsDateRange('LAST_MONTH', '2026-03-10')).toEqual({
      fromDate: '2026-02-01',
      toDate: '2026-02-28',
    });
    expect(resolveAnalyticsDateRange('LAST_3_MONTHS', '2026-02-15')).toEqual({
      fromDate: '2025-12-01',
      toDate: '2026-02-15',
    });
    expect(resolveAnalyticsDateRange('THIS_YEAR', '2026-12-15')).toEqual({
      fromDate: '2026-01-01',
      toDate: '2026-12-15',
    });
    expect(buildMonthSeries('2026-01-01', '2026-04-10', [])).toEqual([
      '2026-01',
      '2026-02',
      '2026-03',
      '2026-04',
    ]);
  });

  it('property INV-12: total spending = sum paid = sum shares for any random expense set & filter', () => {
    const members = [
      { userId: 'u1', name: 'U1' },
      { userId: 'u2', name: 'U2' },
      { userId: 'u3', name: 'U3' },
      { userId: 'u4', name: 'U4' },
    ];
    const dates = ['2026-01-05', '2026-02-14', '2026-03-31', '2026-04-20'] as const;

    const expArb = fc.record({
      payerIdx: fc.integer({ min: 0, max: 3 }),
      amount: fc.integer({ min: 50, max: 100_000 }),
      mask: fc.integer({ min: 1, max: 15 }),
      dateIdx: fc.integer({ min: 0, max: 3 }),
      catIdx: fc.integer({ min: 0, max: EXPENSE_CATEGORIES.length - 1 }),
    });

    fc.assert(
      fc.property(fc.array(expArb, { minLength: 1, maxLength: 20 }), (raw) => {
        const expenses = raw.map((r) => {
          const participants = members.filter((_, i) => (r.mask & (1 << i)) !== 0).map((m) => m.userId);
          const split = computeEqualSplit(toPaise(r.amount), participants);
          if (!split.ok) throw new Error('unexpected split failure');
          return {
            payerUserId: members[r.payerIdx]!.userId,
            amountPaise: r.amount,
            expenseDate: dates[r.dateIdx]!,
            category: EXPENSE_CATEGORIES[r.catIdx]!,
            splits: split.splits.map((s) => ({ userId: s.userId, sharePaise: s.sharePaise })),
          };
        });

        const report = computePureAnalytics({
          members,
          expenses,
          actorUserId: 'u1',
          fromDate: '2026-01-01',
          toDate: '2026-03-31',
        });

        const sumPaid = report.memberBreakdown.reduce((acc, m) => acc + m.paidPaise, 0);
        const sumShare = report.memberBreakdown.reduce((acc, m) => acc + m.sharePaise, 0);
        const sumCats = report.categoryBreakdown.reduce((acc, c) => acc + c.totalPaise, 0);
        const sumMonths = report.monthlyTrend.reduce((acc, m) => acc + m.totalPaise, 0);

        expect(sumPaid).toBe(report.totalSpendingPaise);
        expect(sumShare).toBe(report.totalSpendingPaise);
        expect(sumCats).toBe(report.totalSpendingPaise);
        expect(sumMonths).toBe(report.totalSpendingPaise);
      }),
    );
  });
});
