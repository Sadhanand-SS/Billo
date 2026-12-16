import { headers } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { analyticsUseCases } from '@/composition/analytics';
import { getServerSession } from '@/composition/auth';
import { expenseUseCases } from '@/composition/expenses';
import { groupUseCases } from '@/composition/groups';
import { ledgerUseCases } from '@/composition/ledger';
import { settlementUseCases } from '@/composition/settlements';
import { todayIstDateString } from '@/domain/expenses/date-ist';
import { deriveInvitationState } from '@/domain/invitations/invitation-state';
import { GroupDetailView } from '@/features/groups/ui/GroupDetailView';
import { billoVars } from '@/theme/mui/theme';

export const dynamic = 'force-dynamic';

function formatIst(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export default async function GroupDetailPage({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const hdrs = await headers();
  const session = await getServerSession(hdrs);
  if (!session) {
    redirect('/sign-in');
  }

  const { groupId } = await params;
  const [res, expensesRes, ledgerRes, settlementsRes, analyticsRes] = await Promise.all([
    groupUseCases.getGroupDetail(groupId, hdrs),
    expenseUseCases.listExpenses({ groupId, headers: hdrs }),
    ledgerUseCases.getGroupLedger(groupId, hdrs),
    settlementUseCases.listSettlements(groupId, hdrs),
    analyticsUseCases.getAnalyticsReport({ preset: 'ALL_TIME', groupId, headers: hdrs }),
  ]);

  if (!res.ok) {
    if (res.code === 'UNAUTHENTICATED') {
      redirect('/sign-in');
    }
    return (
      <Paper
        elevation={0}
        sx={{
          p: 4,
          borderRadius: 3,
          bgcolor: billoVars.color.surface.raised,
          border: `1px solid ${billoVars.color.border.subtle}`,
          textAlign: 'center',
        }}
      >
        <Stack spacing={2} alignItems="center">
          <LockOutlinedIcon sx={{ fontSize: 36, color: billoVars.color.text.secondary }} />
          <Typography variant="h1" component="h1">
            This group isn&apos;t available to you.
          </Typography>
          <Typography variant="body2" sx={{ color: billoVars.color.text.secondary, maxWidth: '40ch' }}>
            Either the link is incorrect or you are not a member of this group. Ask an active member for an invitation link to join.
          </Typography>
          <Button
            component={Link}
            href="/groups"
            variant="contained"
            sx={{
              minHeight: 44,
              bgcolor: billoVars.color.primary.main,
              color: billoVars.color.primary.on,
            }}
          >
            Back to your groups
          </Button>
        </Stack>
      </Paper>
    );
  }

  const now = new Date();
  const todayIst = todayIstDateString(now);
  const group = res.data;
  const initialExpenses = expensesRes.ok
    ? {
        totalPaise: expensesRes.data.totalPaise,
        expenses: expensesRes.data.expenses.map((e) => ({
          ...e,
          createdAt: e.createdAt.toISOString(),
          archivedAt: e.archivedAt ? e.archivedAt.toISOString() : null,
        })),
        archivedTotalPaise: expensesRes.data.archivedTotalPaise,
        archivedExpenses: expensesRes.data.archivedExpenses.map((e) => ({
          ...e,
          createdAt: e.createdAt.toISOString(),
          archivedAt: e.archivedAt ? e.archivedAt.toISOString() : null,
        })),
      }
    : { totalPaise: 0, expenses: [], archivedTotalPaise: 0, archivedExpenses: [] };

  const settlements = settlementsRes.ok
    ? settlementsRes.data.map((s) => ({
        ...s,
        createdAt: s.createdAt.toISOString(),
        voidedAt: s.voidedAt ? s.voidedAt.toISOString() : null,
        archivedAt: s.archivedAt ? s.archivedAt.toISOString() : null,
      }))
    : [];

  const initialAnalytics = analyticsRes.ok
    ? analyticsRes.data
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

  return (
    <GroupDetailView
      todayIst={todayIst}
      initialExpenses={initialExpenses}
      ledger={ledgerRes.ok ? ledgerRes.data : null}
      settlements={settlements}
      initialAnalytics={initialAnalytics}
      group={{
        id: group.id,
        name: group.name,
        description: group.description,
        createdAt: group.createdAt.toISOString(),
        archivedAt: group.archivedAt ? group.archivedAt.toISOString() : null,
        myUserId: session.user.id,
        myRole: group.myMembership.role,
        myStatus: group.myMembership.status,
        members: group.members.map((m) => ({
          userId: m.userId,
          name: m.name,
          email: m.email,
          role: m.role,
          status: m.status,
          joinedAtLabel: formatIst(m.joinedAt),
          leftAtLabel: m.leftAt ? formatIst(m.leftAt) : null,
        })),
        invitations: group.invitations.map((inv) => ({
          id: inv.id,
          createdBy: inv.createdBy,
          creatorName: inv.creatorName,
          createdAtLabel: formatIst(inv.createdAt),
          expiresAtLabel: formatIst(inv.expiresAt),
          maxUses: inv.maxUses,
          useCount: inv.useCount,
          state: deriveInvitationState(inv, now),
        })),
      }}
    />
  );
}
