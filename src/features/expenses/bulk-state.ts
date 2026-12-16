export type ExpensesBulkViewState = {
  groupActiveCount: number;
  groupActiveTotalPaise: number;
  groupArchivedCount: number;
  archivedSettlementCount: number;
  liveSettlementCount: number;
  hasGroupSettlements: boolean;
  hasAnyArchived: boolean;
  resetBlockedByArchived: boolean;
  clearBlockedByOrphanedArchivedSettlements: boolean;
  clearAllBlockedByUnsettled: boolean;
  canResetOrphanedSettlements: boolean;
};

/**
 * Derives bulk-action flags and dialog totals strictly from unfiltered whole-group data
 * (`initialData`), never from filtered view rows (RC-04, RC-02 step 2, RC-03).
 */
export function computeExpensesBulkState(params: {
  unfilteredActiveCount: number;
  unfilteredTotalPaise: number;
  unfilteredArchivedCount: number;
  archivedSettlementCount?: number;
  liveSettlementCount: number;
  hasUnsettledBalances: boolean;
}): ExpensesBulkViewState {
  const archivedSettlementCount = params.archivedSettlementCount ?? 0;
  const hasAnyArchived = params.unfilteredArchivedCount > 0 || archivedSettlementCount > 0;
  const resetBlockedByArchived = params.unfilteredActiveCount === 0 && hasAnyArchived;
  const clearBlockedByOrphanedArchivedSettlements =
    params.unfilteredArchivedCount === 0 && archivedSettlementCount > 0;
  const clearAllBlockedByUnsettled =
    params.unfilteredActiveCount > 0 && params.hasUnsettledBalances;
  const canResetOrphanedSettlements =
    params.unfilteredActiveCount === 0 && !hasAnyArchived && params.liveSettlementCount > 0;

  return {
    groupActiveCount: params.unfilteredActiveCount,
    groupActiveTotalPaise: params.unfilteredTotalPaise,
    groupArchivedCount: params.unfilteredArchivedCount,
    archivedSettlementCount,
    liveSettlementCount: params.liveSettlementCount,
    hasGroupSettlements: params.liveSettlementCount > 0,
    hasAnyArchived,
    resetBlockedByArchived,
    clearBlockedByOrphanedArchivedSettlements,
    clearAllBlockedByUnsettled,
    canResetOrphanedSettlements,
  };
}
