import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  MAX_EXPENSE_PAISE,
  formatINR,
  intDiv,
  parseExpenseAmountInput,
  parseRupeeInput,
  toPaise,
} from './paise';

describe('Money paise module (§6.1, §14.2)', () => {
  it('parses golden rupee inputs and rejects malformed values', () => {
    expect(parseRupeeInput('1,234.5')).toEqual({ ok: true, value: toPaise(123450) });
    expect(parseRupeeInput('1000')).toEqual({ ok: true, value: toPaise(100000) });
    expect(parseRupeeInput('0.01')).toEqual({ ok: true, value: toPaise(1) });
    expect(parseRupeeInput('1.234').ok).toBe(false);
    expect(parseRupeeInput('-5').ok).toBe(false);
    expect(parseRupeeInput('1e3').ok).toBe(false);
    expect(parseRupeeInput('').ok).toBe(false);
  });

  it('enforces expense bounds 1 paisa to ₹10,00,000.00 (OD-11, FR-EXP-9)', () => {
    expect(parseExpenseAmountInput('0').ok).toBe(false);
    expect(parseExpenseAmountInput('0.01')).toEqual({ ok: true, value: toPaise(1) });
    expect(parseExpenseAmountInput('10,00,000.00')).toEqual({
      ok: true,
      value: MAX_EXPENSE_PAISE,
    });
    expect(parseExpenseAmountInput('1000000.01').ok).toBe(false);
  });

  it('formats INR with Indian grouping and integer division', () => {
    expect(formatINR(12345678)).toBe('₹1,23,456.78');
    expect(formatINR(100000)).toBe('₹1,000.00');
    expect(formatINR(-18334)).toBe('−₹183.34');
    expect(intDiv(100000, 3)).toBe(33333);
  });

  it('property: parse(format(x)) === x for every valid expense amount', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: MAX_EXPENSE_PAISE }), (amount) => {
        const formatted = formatINR(amount).replace(/^₹/, '');
        const parsed = parseExpenseAmountInput(formatted);
        expect(parsed).toEqual({ ok: true, value: amount });
      }),
    );
  });
});
