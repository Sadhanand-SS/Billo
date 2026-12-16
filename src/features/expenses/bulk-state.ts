export type ExpensesBulkViewState = {
  groupActiveCount: number;
  groupActiveTotalPaise: number;
  groupArchivedCount: number;
  liveSettlementCount: number;
  hasGroupSettlements: boolean;
  clearAllBlockedByArchived: boolean;
  clearAllBlockedByUnsettled: boolean;
  canResetOrphanedSettlements: boolean;
};

/**
 * Derives bulk-action flags and dialog totals strictly from unfiltered whole-group data
 * (`initialData`), never from filtered view rows (RC-04).
 */
export function computeExpensesBulkState(params: {
  unfilteredActiveCount: number;
  unfilteredTotalPaise: number;
  unfilteredArchivedCount: number;
  liveSettlementCount: number;
  hasUnsettledBalances: boolean;
}): ExpensesBulkViewState {
  const clearAllBlockedByArchived = params.unfilteredArchivedCount > 0;
  const clearAllBlockedByUnsettled =
    params.unfilteredActiveCount > 0 && params.hasUnsettledBalances;
  const canResetOrphanedSettlements =
    params.unfilteredActiveCount === 0 &&
    params.unfilteredArchivedCount === 0 &&
    params.liveSettlementCount > 0;

  return {
    groupActiveCount: params.unfilteredActiveCount,
    groupActiveTotalPaise: params.unfilteredTotalPaise,
    groupArchivedCount: params.unfilteredArchivedCount,
    liveSettlementCount: params.liveSettlementCount,
    hasGroupSettlements: params.liveSettlementCount > 0,
    clearAllBlockedByArchived,
    clearAllBlockedByUnsettled,
    canResetOrphanedSettlements,
  };
}
