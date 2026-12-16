import type { ActionResult } from '@/application/errors';
import type {
  AnalyticsExpenseInput,
  AnalyticsFilterCriteria,
  AnalyticsMemberOption,
  AnalyticsSettlementInput,
  CategoryBreakdownPoint,
  CategoryTimelinePoint,
  MemberAnalyticsRow,
  MonthlyTrendPoint,
  SettlementPieSlice,
} from '@/domain/analytics/analytics';

export type GroupSpendingRow = {
  groupId: string;
  groupName: string;
  totalSpendingPaise: number;
  myPaidPaise: number;
  mySharePaise: number;
  myNetAllTimePaise: number;
};

export type AnalyticsMemberWithGroups = AnalyticsMemberOption & {
  groupIds: string[];
};

export type AnalyticsReport = {
  totalSpendingPaise: number;
  myPaidPaise: number;
  mySharePaise: number;
  myPaidMinusSharePaise: number;
  monthlyTrend: MonthlyTrendPoint[];
  dailyTrend: MonthlyTrendPoint[];
  categoryTimeline: CategoryTimelinePoint[];
  categoryBreakdown: CategoryBreakdownPoint[];
  memberBreakdown: MemberAnalyticsRow[];
  activeSeriesMembers: AnalyticsMemberOption[];
  settlementSlices: SettlementPieSlice[];
  totalSettledPaise: number;
  remainingToSettlePaise: number;
  groupSpending: GroupSpendingRow[];
  groups: Array<{ id: string; name: string }>;
  availableMembers: AnalyticsMemberWithGroups[];
  rawExpenses: AnalyticsExpenseInput[];
  rawSettlements: AnalyticsSettlementInput[];
  allTimeNetTotalPaise: number;
};

export interface AnalyticsRepositoryPort {
  getAnalyticsReport(input: {
    actorUserId: string;
    criteria: AnalyticsFilterCriteria;
    todayIst: string;
  }): Promise<ActionResult<AnalyticsReport>>;
}
