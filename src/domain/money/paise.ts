export type Paise = number & { readonly __brand: 'Paise' };

/** OD-11 (DR-007): Maximum single expense amount = ₹10,00,000.00 (100,000,000 paise). */
export const MAX_EXPENSE_PAISE = 100_000_000 as Paise;

export type MoneyParseResult =
  | { ok: true; value: Paise }
  | { ok: false; code: 'INVALID_AMOUNT'; message: string };

export function toPaise(n: number): Paise {
  if (!Number.isSafeInteger(n)) {
    throw new Error(`Expected safe integer paise, received: ${String(n)}`);
  }
  return n as Paise;
}

/** Exact integer division using §6.1 formula (no floating-point division). */
export function intDiv(a: number, n: number): number {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(n) || n <= 0) {
    throw new Error('intDiv requires safe integers and positive divisor.');
  }
  const rem = a % n;
  return (a - rem) / n;
}

const RUPEE_INPUT_REGEX = /^(\d{1,7})(?:\.(\d{1,2}))?$/;
const INDIAN_GROUPER = new Intl.NumberFormat('en-IN');

/**
 * Parses user-entered rupee text into integer paise without floating-point arithmetic (§6.1).
 * Examples: "1,234.5" -> 123450, "1000" -> 100000. Rejects negatives, exponents, >2 decimals.
 */
export function parseRupeeInput(text: string): MoneyParseResult {
  const cleaned = text.trim().replace(/,/g, '');
  const match = RUPEE_INPUT_REGEX.exec(cleaned);
  if (!match) {
    return {
      ok: false,
      code: 'INVALID_AMOUNT',
      message: 'Enter a valid amount in ₹ with up to 2 decimal places.',
    };
  }

  const wholePart = match[1]!;
  const fracPart = match[2] ?? '';
  const rupees = Number.parseInt(wholePart, 10);
  const paiseDigits = fracPart.padEnd(2, '0');
  const paise = Number.parseInt(paiseDigits, 10);

  const total = rupees * 100 + paise;
  if (!Number.isSafeInteger(total)) {
    return {
      ok: false,
      code: 'INVALID_AMOUNT',
      message: 'Amount is out of range.',
    };
  }

  return { ok: true, value: total as Paise };
}

export function parseExpenseAmountInput(text: string): MoneyParseResult {
  const parsed = parseRupeeInput(text);
  if (!parsed.ok) {
    return parsed;
  }
  if (parsed.value < 1) {
    return {
      ok: false,
      code: 'INVALID_AMOUNT',
      message: 'Expense amount must be at least ₹0.01.',
    };
  }
  if (parsed.value > MAX_EXPENSE_PAISE) {
    return {
      ok: false,
      code: 'INVALID_AMOUNT',
      message: `Expense amount cannot exceed ${formatINR(MAX_EXPENSE_PAISE)}.`,
    };
  }
  return parsed;
}

/**
 * Formats integer paise in Indian rupee grouping (§6.1): 12345678 -> "₹1,23,456.78".
 * Negative values prefix "−₹..." (tabular numerals should be applied in CSS).
 */
export function formatINR(p: Paise | number): string {
  if (!Number.isSafeInteger(p)) {
    throw new Error(`formatINR requires safe integer paise, got ${String(p)}`);
  }
  const negative = p < 0;
  const abs = negative ? -p : p;
  const paise = abs % 100;
  const rupees = (abs - paise) / 100;
  const groupedRupees = INDIAN_GROUPER.format(rupees);
  const paiseStr = String(paise).padStart(2, '0');
  return `${negative ? '−' : ''}₹${groupedRupees}.${paiseStr}`;
}
