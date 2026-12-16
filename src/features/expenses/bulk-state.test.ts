import { describe, expect, it } from 'vitest';
import { computeExpensesBulkState } from './bulk-state';
import { clearAllExpensesSchema } from './schemas';

describe('expenses bulk-action state and clearAll schema (RC-02 step 2, RC-03, RC-04)', () => {
  it('computes whole-group bulk flags independent of zero-match filters', () => {
    const state = computeExpensesBulkState({
      unfilteredActiveCount: 3,
      unfilteredTotalPaise: 150_000,
      unfilteredArchivedCount: 1,
      archivedSettlementCount: 1,
      liveSettlementCount: 2,
      hasUnsettledBalances: false,
    });

    expect(state).toEqual({
      groupActiveCount: 3,
      groupActiveTotalPaise: 150_000,
      groupArchivedCount: 1,
      archivedSettlementCount: 1,
      liveSettlementCount: 2,
      hasGroupSettlements: true,
      hasAnyArchived: true,
      resetBlockedByArchived: false,
      clearBlockedByOrphanedArchivedSettlements: false,
      clearAllBlockedByUnsettled: false,
      canResetOrphanedSettlements: false,
    });
  });

  it('enables orphaned settlement reset only when unfiltered active and archived counts are zero', () => {
    expect(
      computeExpensesBulkState({
        unfilteredActiveCount: 0,
        unfilteredTotalPaise: 0,
        unfilteredArchivedCount: 0,
        liveSettlementCount: 1,
        hasUnsettledBalances: true,
      }).canResetOrphanedSettlements,
    ).toBe(true);

    expect(
      computeExpensesBulkState({
        unfilteredActiveCount: 0,
        unfilteredTotalPaise: 0,
        unfilteredArchivedCount: 1,
        liveSettlementCount: 1,
        hasUnsettledBalances: true,
      }),
    ).toMatchObject({
      resetBlockedByArchived: true,
      canResetOrphanedSettlements: false,
      hasAnyArchived: true,
    });

    expect(
      computeExpensesBulkState({
        unfilteredActiveCount: 0,
        unfilteredTotalPaise: 0,
        unfilteredArchivedCount: 0,
        archivedSettlementCount: 2,
        liveSettlementCount: 0,
        hasUnsettledBalances: false,
      }),
    ).toMatchObject({
      hasAnyArchived: true,
      resetBlockedByArchived: true,
      clearBlockedByOrphanedArchivedSettlements: true,
      canResetOrphanedSettlements: false,
    });

    expect(
      computeExpensesBulkState({
        unfilteredActiveCount: 1,
        unfilteredTotalPaise: 100_000,
        unfilteredArchivedCount: 0,
        archivedSettlementCount: 1,
        liveSettlementCount: 1,
        hasUnsettledBalances: false,
      }),
    ).toMatchObject({
      clearBlockedByOrphanedArchivedSettlements: true,
      hasAnyArchived: true,
    });
  });

  it('validates expected counts on clearAllExpensesSchema', () => {
    const groupId = '00000000-0000-4000-8000-000000000010';
    expect(
      clearAllExpensesSchema.safeParse({
        groupId,
        expected: { activeExpenses: 2, liveSettlements: 1 },
      }).success,
    ).toBe(true);

    expect(
      clearAllExpensesSchema.safeParse({
        groupId,
      }).success,
    ).toBe(false);

    expect(
      clearAllExpensesSchema.safeParse({
        groupId,
        expected: { activeExpenses: -1, liveSettlements: 0 },
      }).success,
    ).toBe(false);
  });
});
