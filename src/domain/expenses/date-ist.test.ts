import { describe, expect, it } from 'vitest';
import { computeNetBalances, diffNetBalances } from '../ledger/net-balances';
import { toPaise } from '../money/paise';
import { todayIstDateString, validateExpenseDate } from './date-ist';

describe('Expense IST dates and net balance ledger (§6.4, OD-12a)', () => {
  it('computes today in Asia/Kolkata across UTC midnight', () => {
    // 2026-12-15 19:00 UTC is 2026-12-16 00:30 IST
    const utcEvening = new Date('2026-12-15T19:00:00Z');
    expect(todayIstDateString(utcEvening)).toBe('2026-12-16');
    expect(validateExpenseDate('2026-12-16', utcEvening)).toEqual({
      ok: true,
      dateStr: '2026-12-16',
    });
    expect(validateExpenseDate('2026-12-17', utcEvening).ok).toBe(false);
    expect(validateExpenseDate('2026-02-30', utcEvening).ok).toBe(false);
  });

  it('computes Goa Trip net balances and diffs summing to 0 (INV-4)', () => {
    const nets = computeNetBalances([
      {
        payerUserId: 'asha',
        amountPaise: 100_000,
        splits: [
          { userId: 'asha', sharePaise: 33_334 },
          { userId: 'bharat', sharePaise: 33_333 },
          { userId: 'chitra', sharePaise: 33_333 },
        ],
      },
      {
        payerUserId: 'bharat',
        amountPaise: 300_000,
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
        splits: [
          { userId: 'asha', sharePaise: 10_000 },
          { userId: 'dev', sharePaise: 50_000 },
        ],
      },
    ]);

    expect(nets.get('asha')).toBe(toPaise(-18_334));
    expect(nets.get('bharat')).toBe(toPaise(191_667));
    expect(nets.get('chitra')).toBe(toPaise(-48_333));
    expect(nets.get('dev')).toBe(toPaise(-125_000));

    const empty = new Map();
    expect(diffNetBalances(empty, nets)).toEqual({
      asha: -18_334,
      bharat: 191_667,
      chitra: -48_333,
      dev: -125_000,
    });
  });
});
