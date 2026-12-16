/**
 * Converts PostgreSQL SUM/bigint aggregates into safe JavaScript integers (§6.1).
 * Throws AGGREGATE_OUT_OF_RANGE if the value exceeds Number.MAX_SAFE_INTEGER.
 */
export function safeAggregateToNumber(value: bigint | number | null | undefined): number {
  if (value === null || value === undefined) {
    return 0;
  }
  const asNumber = typeof value === 'bigint' ? Number(value) : value;
  if (!Number.isSafeInteger(asNumber)) {
    throw new Error('AGGREGATE_OUT_OF_RANGE');
  }
  return asNumber;
}
