import type { Prisma } from '@prisma/client';

/**
 * Single authoritative definition of "live" rows (§6.4, DR-009, C-26):
 * not soft-deleted / not voided AND not archived.
 */
export const LIVE_EXPENSE_WHERE = {
  deletedAt: null,
  archivedAt: null,
} satisfies Prisma.ExpenseWhereInput;

export const LIVE_SETTLEMENT_WHERE = {
  voidedAt: null,
  archivedAt: null,
} satisfies Prisma.SettlementWhereInput;
