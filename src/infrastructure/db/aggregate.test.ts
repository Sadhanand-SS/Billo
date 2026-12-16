import { describe, expect, it } from 'vitest';
import { safeAggregateToNumber } from './aggregate';

describe('PostgreSQL BigInt aggregate converter (§6.1)', () => {
  it('converts safe BigInt aggregates and throws AGGREGATE_OUT_OF_RANGE otherwise', () => {
    expect(safeAggregateToNumber(null)).toBe(0);
    expect(safeAggregateToNumber(460_000n)).toBe(460_000);
    expect(() => safeAggregateToNumber(BigInt(Number.MAX_SAFE_INTEGER) + 1n)).toThrow(
      'AGGREGATE_OUT_OF_RANGE',
    );
  });
});
