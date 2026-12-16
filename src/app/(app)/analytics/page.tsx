import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { analyticsUseCases } from '@/composition/analytics';
import { getServerSession } from '@/composition/auth';
import { todayIstDateString } from '@/domain/expenses/date-ist';
import { AnalyticsView } from '@/features/analytics/ui/AnalyticsView';
import { DashboardLiveSync } from '@/features/ledger/ui/DashboardLiveSync';
import { ledgerUseCases } from '@/composition/ledger';

export const dynamic = 'force-dynamic';

export default async function AnalyticsPage() {
  const hdrs = await headers();
  const [session, reportRes, positionRes] = await Promise.all([
    getServerSession(hdrs),
    analyticsUseCases.getAnalyticsReport({ preset: 'ALL_TIME', headers: hdrs }),
    ledgerUseCases.getDashboardPosition(hdrs),
  ]);

  if (!session) {
    redirect('/sign-in');
  }

  const todayIst = todayIstDateString(new Date());
  const initialReport = reportRes.ok
    ? reportRes.data
    : {
        totalSpendingPaise: 0,
        myPaidPaise: 0,
        mySharePaise: 0,
        myPaidMinusSharePaise: 0,
        monthlyTrend: [],
        dailyTrend: [],
        categoryTimeline: [],
        categoryBreakdown: [],
        memberBreakdown: [],
        activeSeriesMembers: [],
        settlementSlices: [],
        totalSettledPaise: 0,
        remainingToSettlePaise: 0,
        groupSpending: [],
        groups: [],
        availableMembers: [],
        rawExpenses: [],
        rawSettlements: [],
        allTimeNetTotalPaise: 0,
      };

  const latestAuditId = positionRes.ok ? positionRes.data.latestAuditEventId : '0';

  return (
    <>
      <DashboardLiveSync latestAuditEventId={latestAuditId} />
      <AnalyticsView
        initialReport={initialReport}
        currentUserId={session.user.id}
        todayIst={todayIst}
      />
    </>
  );
}
