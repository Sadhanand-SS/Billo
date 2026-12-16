import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_EXPENSE_PAISE, toPaise } from '../money/paise';
import {
  computeEqualSplit,
  computeExactSplit,
  computePercentageSplit,
  parsePercentageInputToBp,
} from './split-engine';

describe('Split engine golden examples & properties (§6.3, §14.2)', () => {
  it('equal split golden §6.3.1: ₹1,000.00 among Asha, Bharat, Chitra', () => {
    const res = computeEqualSplit(toPaise(100_000), ['chitra', 'asha', 'bharat']);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.splits.map((s) => [s.userId, s.sharePaise])).toEqual([
      ['asha', 33334],
      ['bharat', 33333],
      ['chitra', 33333],
    ]);
  });

  it('exact split golden §6.3.2: rejects mismatch with exact difference', () => {
    const valid = computeExactSplit(toPaise(100_000), [
      { userId: 'asha', amountPaise: 40_000 },
      { userId: 'bharat', amountPaise: 35_000 },
      { userId: 'chitra', amountPaise: 25_000 },
    ]);
    expect(valid.ok).toBe(true);

    const mismatch = computeExactSplit(toPaise(100_000), [
      { userId: 'asha', amountPaise: 40_000 },
      { userId: 'bharat', amountPaise: 35_000 },
      { userId: 'chitra', amountPaise: 24_999 },
    ]);
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) {
      expect(mismatch.code).toBe('SPLIT_SUM_MISMATCH');
      expect(mismatch.differencePaise).toBe(1);
      expect(mismatch.message).toContain('₹0.01');
    }
  });

  it('percentage split golden §6.3.3: ₹999.99 at 33.33% / 33.33% / 33.34%', () => {
    const res = computePercentageSplit(toPaise(99_999), [
      { userId: 'chitra', basisPoints: 3334 },
      { userId: 'asha', basisPoints: 3333 },
      { userId: 'bharat', basisPoints: 3333 },
    ]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.splits.map((s) => [s.userId, s.sharePaise])).toEqual([
      ['asha', 33330],
      ['bharat', 33330],
      ['chitra', 33339],
    ]);
  });

  it('parses percentage strings to basis points accurately', () => {
    expect(parsePercentageInputToBp('33.33')).toEqual({ ok: true, basisPoints: 3333 });
    expect(parsePercentageInputToBp('50')).toEqual({ ok: true, basisPoints: 5000 });
    expect(parsePercentageInputToBp('0').ok).toBe(false);
    expect(parsePercentageInputToBp('33.333').ok).toBe(false);
  });

  it('property: equal split satisfies INV-2, INV-3, and INV-6', () => {
    const idsArb = fc.uniqueArray(fc.stringMatching(/^[a-z0-9]{4,10}$/), {
      minLength: 1,
      maxLength: 20,
    });
    fc.assert(
      fc.property(idsArb, fc.integer({ min: 20, max: MAX_EXPENSE_PAISE }), (ids, amount) => {
        const resA = computeEqualSplit(toPaise(amount), ids);
        const resB = computeEqualSplit(toPaise(amount), [...ids].reverse());
        expect(resA.ok).toBe(true);
        expect(resB.ok).toBe(true);
        if (!resA.ok || !resB.ok) return;

        const sum = resA.splits.reduce((acc, s) => acc + s.sharePaise, 0);
        const shares = resA.splits.map((s) => s.sharePaise);
        expect(sum).toBe(amount);
        expect(Math.min(...shares)).toBeGreaterThanOrEqual(1);
        expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
        expect(resA.splits).toEqual(resB.splits);
      }),
    );
  });

  it('property: percentage split satisfies INV-2, INV-5, INV-6, and 1-paisa proportionality', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 10_000, max: MAX_EXPENSE_PAISE }),
        fc.integer({ min: 2, max: 10 }),
        fc.array(fc.integer({ min: 1, max: 100 }), { minLength: 10, maxLength: 10 }),
        (amount, n, weights) => {
          const picked = weights.slice(0, n);
          const totalW = picked.reduce((a, b) => a + b, 0);
          const bps = picked.map((w) => Math.floor((w * (10_000 - n)) / totalW) + 1);
          const bpDiff = 10_000 - bps.reduce((a, b) => a + b, 0);
          bps[0] = bps[0]! + bpDiff;

          const entries = bps.map((bp, i) => ({
            userId: `u${String(i).padStart(2, '0')}`,
            basisPoints: bp,
          }));
          const resA = computePercentageSplit(toPaise(amount), entries);
          const resB = computePercentageSplit(toPaise(amount), [...entries].reverse());
          expect(resA.ok).toBe(true);
          expect(resB.ok).toBe(true);
          if (!resA.ok || !resB.ok) {
            throw new Error('Expected valid percentage split to succeed');
          }

          const sum = resA.splits.reduce((acc, s) => acc + s.sharePaise, 0);
          expect(sum).toBe(amount);
          expect(resA.splits).toEqual(resB.splits);
          for (const split of resA.splits) {
            expect(split.sharePaise).toBeGreaterThanOrEqual(1);
            const bp = split.inputBp!;
            expect(Math.abs(split.sharePaise * 10_000 - amount * bp)).toBeLessThan(10_000);
          }
        },
      ),
    );
  });
});
