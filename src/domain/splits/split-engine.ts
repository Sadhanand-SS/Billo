import { type Paise, formatINR, intDiv, toPaise } from '../money/paise';

export type SplitMethodValue = 'EQUAL' | 'EXACT' | 'PERCENTAGE';

export type ComputedSplitRow = {
  userId: string;
  sharePaise: Paise;
  inputPaise: Paise | null;
  inputBp: number | null;
};

export type SplitComputationErrorCode =
  | 'VALIDATION_FAILED'
  | 'SPLIT_SUM_MISMATCH'
  | 'PERCENT_TOTAL_INVALID'
  | 'SHARE_TOO_SMALL';

export type SplitComputationResult =
  | { ok: true; method: SplitMethodValue; splits: ComputedSplitRow[] }
  | {
      ok: false;
      code: SplitComputationErrorCode;
      message: string;
      differencePaise?: number;
      differenceBp?: number;
    };

export type SplitInput =
  | { method: 'EQUAL'; participantUserIds: readonly string[] }
  | { method: 'EXACT'; entries: readonly { userId: string; amountPaise: number }[] }
  | { method: 'PERCENTAGE'; entries: readonly { userId: string; basisPoints: number }[] };

function compareIdsAsc(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function hasDuplicateIds(ids: readonly string[]): boolean {
  return new Set(ids).size !== ids.length;
}

/**
 * §6.3.1 Equal split: remainder paise go +1 each in ascending userId order (A-1, INV-6).
 */
export function computeEqualSplit(
  amount: Paise,
  participantUserIds: readonly string[],
): SplitComputationResult {
  if (!Number.isSafeInteger(amount) || amount < 1) {
    return {
      ok: false,
      code: 'VALIDATION_FAILED',
      message: 'Expense amount must be at least ₹0.01.',
    };
  }
  if (participantUserIds.length === 0) {
    return {
      ok: false,
      code: 'VALIDATION_FAILED',
      message: 'Select at least one participant.',
    };
  }
  if (hasDuplicateIds(participantUserIds)) {
    return {
      ok: false,
      code: 'VALIDATION_FAILED',
      message: 'Participants must be unique.',
    };
  }

  const ordered = [...participantUserIds].sort(compareIdsAsc);
  const n = ordered.length;
  if (amount < n) {
    return {
      ok: false,
      code: 'SHARE_TOO_SMALL',
      message: 'Each participant share must be at least ₹0.01.',
    };
  }

  const remainder = amount % n;
  const base = intDiv(amount, n);

  const splits: ComputedSplitRow[] = ordered.map((userId, index) => ({
    userId,
    sharePaise: toPaise(base + (index < remainder ? 1 : 0)),
    inputPaise: null,
    inputBp: null,
  }));

  return { ok: true, method: 'EQUAL', splits };
}

/**
 * §6.3.2 Exact split: every share >= 1 paisa, Σ inputs === amount (INV-2, INV-3).
 */
export function computeExactSplit(
  amount: Paise,
  entries: readonly { userId: string; amountPaise: number }[],
): SplitComputationResult {
  if (!Number.isSafeInteger(amount) || amount < 1) {
    return {
      ok: false,
      code: 'VALIDATION_FAILED',
      message: 'Expense amount must be at least ₹0.01.',
    };
  }
  if (entries.length === 0) {
    return {
      ok: false,
      code: 'VALIDATION_FAILED',
      message: 'Select at least one participant.',
    };
  }
  if (hasDuplicateIds(entries.map((e) => e.userId))) {
    return {
      ok: false,
      code: 'VALIDATION_FAILED',
      message: 'Participants must be unique.',
    };
  }

  let sum = 0;
  for (const entry of entries) {
    if (!Number.isSafeInteger(entry.amountPaise)) {
      return {
        ok: false,
        code: 'VALIDATION_FAILED',
        message: 'Exact shares must be whole paise.',
      };
    }
    if (entry.amountPaise < 1) {
      return {
        ok: false,
        code: 'SHARE_TOO_SMALL',
        message: 'Every participant share must be at least ₹0.01.',
      };
    }
    sum += entry.amountPaise;
  }

  if (sum !== amount) {
    const diff = amount - sum;
    const absDiff = diff < 0 ? -diff : diff;
    return {
      ok: false,
      code: 'SPLIT_SUM_MISMATCH',
      differencePaise: diff,
      message:
        diff > 0
          ? `That doesn't add up: ${formatINR(absDiff)} is still unassigned.`
          : `That doesn't add up: ${formatINR(absDiff)} over the total.`,
    };
  }

  const ordered = [...entries].sort((a, b) => compareIdsAsc(a.userId, b.userId));
  const splits: ComputedSplitRow[] = ordered.map((e) => {
    const p = toPaise(e.amountPaise);
    return {
      userId: e.userId,
      sharePaise: p,
      inputPaise: p,
      inputBp: null,
    };
  });

  return { ok: true, method: 'EXACT', splits };
}

/**
 * §6.3.3 Percentage split (largest remainder, ties broken by userId ascending; INV-5, INV-6).
 */
export function computePercentageSplit(
  amount: Paise,
  entries: readonly { userId: string; basisPoints: number }[],
): SplitComputationResult {
  if (!Number.isSafeInteger(amount) || amount < 1) {
    return {
      ok: false,
      code: 'VALIDATION_FAILED',
      message: 'Expense amount must be at least ₹0.01.',
    };
  }
  if (entries.length === 0) {
    return {
      ok: false,
      code: 'VALIDATION_FAILED',
      message: 'Select at least one participant.',
    };
  }
  if (hasDuplicateIds(entries.map((e) => e.userId))) {
    return {
      ok: false,
      code: 'VALIDATION_FAILED',
      message: 'Participants must be unique.',
    };
  }

  let totalBp = 0;
  for (const entry of entries) {
    if (!Number.isSafeInteger(entry.basisPoints) || entry.basisPoints < 1 || entry.basisPoints > 10_000) {
      return {
        ok: false,
        code: 'PERCENT_TOTAL_INVALID',
        message: 'Every participant percentage must be greater than 0%.',
      };
    }
    totalBp += entry.basisPoints;
  }

  if (totalBp !== 10_000) {
    const diffBp = 10_000 - totalBp;
    const absBp = diffBp < 0 ? -diffBp : diffBp;
    const pctWhole = intDiv(absBp, 100);
    const pctFrac = String(absBp % 100).padStart(2, '0');
    const totalWhole = intDiv(totalBp, 100);
    const totalFrac = String(totalBp % 100).padStart(2, '0');
    return {
      ok: false,
      code: 'PERCENT_TOTAL_INVALID',
      differenceBp: diffBp,
      message:
        diffBp > 0
          ? `Percentages add up to ${totalWhole}.${totalFrac}%. Add ${pctWhole}.${pctFrac}% to someone.`
          : `Percentages add up to ${totalWhole}.${totalFrac}%. Remove ${pctWhole}.${pctFrac}%.`,
    };
  }

  const computed = entries.map((entry) => {
    const q = amount * entry.basisPoints; // <= 10^12, exact safe integer (§6.1)
    const frac = q % 10_000;
    const base = (q - frac) / 10_000;
    return {
      userId: entry.userId,
      basisPoints: entry.basisPoints,
      base,
      frac,
    };
  });

  const baseSum = computed.reduce((acc, row) => acc + row.base, 0);
  const remainder = amount - baseSum;

  const byRemainder = [...computed].sort((a, b) => {
    if (b.frac !== a.frac) {
      return b.frac - a.frac;
    }
    return compareIdsAsc(a.userId, b.userId);
  });

  const plusOneIds = new Set(byRemainder.slice(0, remainder).map((r) => r.userId));

  const splits: ComputedSplitRow[] = [...computed]
    .sort((a, b) => compareIdsAsc(a.userId, b.userId))
    .map((row) => ({
      userId: row.userId,
      sharePaise: toPaise(row.base + (plusOneIds.has(row.userId) ? 1 : 0)),
      inputPaise: null,
      inputBp: row.basisPoints,
    }));

  if (splits.some((s) => s.sharePaise < 1)) {
    return {
      ok: false,
      code: 'SHARE_TOO_SMALL',
      message: 'Every participant share must be at least ₹0.01.',
    };
  }

  return { ok: true, method: 'PERCENTAGE', splits };
}

export function computeSplit(amount: Paise, input: SplitInput): SplitComputationResult {
  switch (input.method) {
    case 'EQUAL':
      return computeEqualSplit(amount, input.participantUserIds);
    case 'EXACT':
      return computeExactSplit(amount, input.entries);
    case 'PERCENTAGE':
      return computePercentageSplit(amount, input.entries);
  }
}

const PERCENT_INPUT_REGEX = /^(\d{1,3})(?:\.(\d{1,2}))?$/;

/** Parses percentage text (0.01 to 100.00, up to 2 decimals) into integer basis points (A-3). */
export function parsePercentageInputToBp(text: string):
  | { ok: true; basisPoints: number }
  | { ok: false; message: string } {
  const cleaned = text.trim();
  const match = PERCENT_INPUT_REGEX.exec(cleaned);
  if (!match) {
    return { ok: false, message: 'Enter a percentage with up to 2 decimals.' };
  }
  const whole = Number.parseInt(match[1]!, 10);
  const frac = Number.parseInt((match[2] ?? '').padEnd(2, '0'), 10);
  const bp = whole * 100 + frac;
  if (bp < 1 || bp > 10_000) {
    return { ok: false, message: 'Percentage must be between 0.01% and 100%.' };
  }
  return { ok: true, basisPoints: bp };
}

export function formatBpAsPercent(bp: number): string {
  const frac = bp % 100;
  const whole = (bp - frac) / 100;
  return `${whole}.${String(frac).padStart(2, '0')}%`;
}
