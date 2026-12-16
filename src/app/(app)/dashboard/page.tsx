import { headers } from 'next/headers';
import Link from 'next/link';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import ArrowDownwardRoundedIcon from '@mui/icons-material/ArrowDownwardRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import ArrowUpwardRoundedIcon from '@mui/icons-material/ArrowUpwardRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import BarChartRoundedIcon from '@mui/icons-material/BarChartRounded';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import PieChartRoundedIcon from '@mui/icons-material/PieChartRounded';
import { analyticsUseCases } from '@/composition/analytics';
import { getServerSession } from '@/composition/auth';
import { ledgerUseCases } from '@/composition/ledger';
import { formatINR } from '@/domain/money/paise';
import {
  CategoryLineChart,
  MonthlyTrendChart,
  SettlementPieChart,
} from '@/features/analytics/ui/AnalyticsCharts';
import { DashboardLiveSync } from '@/features/ledger/ui/DashboardLiveSync';
import {
  billoGlassCardSx,
  billoGlassInsetSx,
  billoGlassSurfaceSx,
  billoVars,
} from '@/theme/mui/theme';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const hdrs = await headers();
  const [session, positionRes, analyticsRes] = await Promise.all([
    getServerSession(hdrs),
    ledgerUseCases.getDashboardPosition(hdrs),
    analyticsUseCases.getAnalyticsReport({ preset: 'ALL_TIME', headers: hdrs }),
  ]);

  const analytics = analyticsRes.ok ? analyticsRes.data : null;
  const recentMonths = analytics ? analytics.monthlyTrend.slice(-6) : [];

  const position = positionRes.ok
    ? positionRes.data
    : {
        totalPaidPaise: 0,
        totalSharePaise: 0,
        totalOwedToMePaise: 0,
        totalIOwePaise: 0,
        netPositionPaise: 0,
        latestAuditEventId: '0',
        groups: [],
      };

  const activeGroups = position.groups.filter(
    (g) => g.archivedAt === null && g.myStatus === 'ACTIVE',
  );

  const isOwed = position.netPositionPaise > 0;
  const isOwing = position.netPositionPaise < 0;

  const netStatusBadge = isOwed
    ? {
        label: 'Net receivable',
        bg: billoVars.color.status.success.container,
        fg: billoVars.color.status.success.onContainer,
      }
    : isOwing
      ? {
          label: 'Net payable',
          bg: billoVars.color.status.error.container,
          fg: billoVars.color.status.error.onContainer,
        }
      : {
          label: 'All settled',
          bg: billoVars.color.secondary.container,
          fg: billoVars.color.secondary.onContainer,
        };

  const netColor = isOwed
    ? billoVars.color.finance.owed
    : isOwing
      ? billoVars.color.finance.owes
      : billoVars.color.finance.settled;

  const netHeadline = isOwed
    ? 'You are owed'
    : isOwing
      ? 'You owe overall'
      : 'All square overall';

  const netAmountDisplay = isOwed
    ? formatINR(position.netPositionPaise)
    : isOwing
      ? formatINR(-position.netPositionPaise)
      : formatINR(0);

  const totalActivityPaise = position.totalPaidPaise + position.totalSharePaise;
  const paidBarPercent =
    totalActivityPaise > 0
      ? Math.round((position.totalPaidPaise * 100) / totalActivityPaise)
      : 50;

  return (
    <Stack spacing={3.5}>
      <DashboardLiveSync latestAuditEventId={position.latestAuditEventId} />
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        spacing={2}
      >
        <Box>
          <Typography variant="h1" component="h1">
            Welcome back, {session?.user.name ?? 'friend'}
          </Typography>
          <Typography variant="body2" sx={{ color: billoVars.color.text.secondary, mt: 0.5 }}>
            {activeGroups.length === 0
              ? 'Create a group or accept an invitation to start splitting expenses.'
              : `Live balance summary across ${activeGroups.length} active ${activeGroups.length === 1 ? 'group' : 'groups'}.`}
          </Typography>
        </Box>

        <Button
          component={Link}
          href="/groups"
          variant="contained"
          startIcon={<GroupRoundedIcon />}
          sx={{
            minHeight: 44,
            px: 2.5,
            bgcolor: billoVars.color.primary.main,
            color: billoVars.color.primary.on,
            flexShrink: 0,
          }}
        >
          {activeGroups.length === 0 ? 'Create group' : 'Manage groups'}
        </Button>
      </Stack>

      <Paper
        elevation={0}
        sx={{
          ...billoGlassSurfaceSx,
          p: { xs: 2.5, sm: 3.5 },
          borderRadius: 4,
        }}
      >
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: '1.35fr 1fr' },
            gap: { xs: 2.5, md: 3.5 },
            alignItems: 'center',
          }}
        >
          <Stack spacing={1.75}>
            <Stack direction="row" spacing={1} alignItems="center">
              <Chip
                size="small"
                icon={
                  isOwed ? (
                    <ArrowDownwardRoundedIcon fontSize="small" />
                  ) : isOwing ? (
                    <ArrowUpwardRoundedIcon fontSize="small" />
                  ) : (
                    <CheckCircleRoundedIcon fontSize="small" />
                  )
                }
                label={netStatusBadge.label}
                sx={{
                  bgcolor: netStatusBadge.bg,
                  color: netStatusBadge.fg,
                  fontWeight: 600,
                  '& .MuiChip-icon': { color: netStatusBadge.fg },
                }}
              />
              <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                Combined net balance
              </Typography>
            </Stack>

            <Box>
              <Typography
                variant="body2"
                fontWeight={600}
                sx={{ color: billoVars.color.text.secondary }}
              >
                {netHeadline}
              </Typography>
              <Typography
                sx={{
                  fontFamily: 'var(--font-bricolage), var(--font-inter), sans-serif',
                  fontSize: { xs: '2rem', sm: '2.5rem' },
                  lineHeight: 1.15,
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                  color: netColor,
                  mt: 0.25,
                }}
              >
                {netAmountDisplay}
              </Typography>
            </Box>

            <Box sx={{ pt: 0.5 }}>
              <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.75 }}>
                <Typography
                  variant="caption"
                  sx={{ color: billoVars.color.text.secondary, fontVariantNumeric: 'tabular-nums' }}
                >
                  Paid up front: <strong>{formatINR(position.totalPaidPaise)}</strong>
                </Typography>
                <Typography
                  variant="caption"
                  sx={{ color: billoVars.color.text.secondary, fontVariantNumeric: 'tabular-nums' }}
                >
                  Your share: <strong>{formatINR(position.totalSharePaise)}</strong>
                </Typography>
              </Stack>
              <Box
                aria-hidden
                sx={{
                  height: 8,
                  borderRadius: 99,
                  bgcolor: `color-mix(in srgb, ${billoVars.color.text.primary} 12%, transparent)`,
                  overflow: 'hidden',
                  display: 'flex',
                }}
              >
                <Box
                  sx={{
                    width: `${paidBarPercent}%`,
                    bgcolor:
                      totalActivityPaise > 0
                        ? billoVars.color.primary.main
                        : billoVars.color.border.default,
                    transition: 'width 300ms ease',
                  }}
                />
                {totalActivityPaise > 0 ? (
                  <Box
                    sx={{
                      flex: 1,
                      bgcolor: billoVars.color.secondary.container,
                    }}
                  />
                ) : null}
              </Box>
            </Box>
          </Stack>

          <Box
            sx={{
              ...billoGlassInsetSx,
              p: 2.25,
              borderRadius: 3,
            }}
          >
            <Typography
              variant="caption"
              fontWeight={600}
              sx={{ color: billoVars.color.text.secondary, display: 'block', mb: 1.5 }}
            >
              Balance breakdown
            </Typography>
            <Stack spacing={1.5}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Stack direction="row" spacing={1} alignItems="center">
                  <ArrowDownwardRoundedIcon
                    fontSize="small"
                    sx={{ color: billoVars.color.finance.owed }}
                    aria-hidden
                  />
                  <Typography variant="body2" fontWeight={500}>
                    Others owe you
                  </Typography>
                </Stack>
                <Typography
                  variant="body1"
                  fontWeight={700}
                  sx={{
                    fontVariantNumeric: 'tabular-nums',
                    color:
                      position.totalOwedToMePaise > 0
                        ? billoVars.color.finance.owed
                        : billoVars.color.text.primary,
                  }}
                >
                  {formatINR(position.totalOwedToMePaise)}
                </Typography>
              </Stack>

              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Stack direction="row" spacing={1} alignItems="center">
                  <ArrowUpwardRoundedIcon
                    fontSize="small"
                    sx={{ color: billoVars.color.finance.owes }}
                    aria-hidden
                  />
                  <Typography variant="body2" fontWeight={500}>
                    You owe others
                  </Typography>
                </Stack>
                <Typography
                  variant="body1"
                  fontWeight={700}
                  sx={{
                    fontVariantNumeric: 'tabular-nums',
                    color:
                      position.totalIOwePaise > 0
                        ? billoVars.color.finance.owes
                        : billoVars.color.text.primary,
                  }}
                >
                  {formatINR(position.totalIOwePaise)}
                </Typography>
              </Stack>

              <Box sx={{ pt: 1, borderTop: `1px solid ${billoVars.color.border.subtle}` }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                    Active groups
                  </Typography>
                  <Typography variant="body2" fontWeight={700}>
                    {activeGroups.length}
                  </Typography>
                </Stack>
              </Box>
            </Stack>
          </Box>
        </Box>
      </Paper>

      <Stack spacing={1.75}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Stack direction="row" spacing={1} alignItems="center">
            <BarChartRoundedIcon sx={{ color: billoVars.color.primary.main }} fontSize="small" />
            <Typography variant="h2" component="h2">
              Spending &amp; share overview
            </Typography>
          </Stack>
          <Button
            component={Link}
            href="/analytics"
            size="small"
            endIcon={<ArrowForwardRoundedIcon fontSize="small" />}
            sx={{ color: billoVars.color.primary.main }}
          >
            Full analytics
          </Button>
        </Stack>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', lg: '1.25fr 1fr' },
            gap: 2,
          }}
        >
          <Paper
            elevation={0}
            sx={{
              ...billoGlassCardSx,
              p: 2.5,
              borderRadius: 3,
            }}
          >
            <Typography variant="body1" fontWeight={700} sx={{ mb: 1 }}>
              Monthly expenses by user
            </Typography>
            <MonthlyTrendChart
              monthlyData={recentMonths}
              dailyData={analytics?.dailyTrend ?? []}
              seriesMembers={analytics?.activeSeriesMembers ?? []}
              currentUserId={session?.user.id ?? ''}
              compact
            />
          </Paper>

          <Paper
            elevation={0}
            sx={{
              ...billoGlassCardSx,
              p: 2.5,
              borderRadius: 3,
            }}
          >
            <Typography variant="body1" fontWeight={700} sx={{ mb: 1 }}>
              Categories line graph
            </Typography>
            <CategoryLineChart
              timeline={analytics?.categoryTimeline ?? []}
              categories={analytics?.categoryBreakdown ?? []}
              seriesMembers={analytics?.activeSeriesMembers ?? []}
              currentUserId={session?.user.id ?? ''}
              compact
            />
          </Paper>
        </Box>

        {(analytics?.settlementSlices.length ?? 0) > 0 ? (
          <Paper
            elevation={0}
            sx={{
              ...billoGlassCardSx,
              p: 2.5,
              borderRadius: 3,
            }}
          >
            <Typography variant="body1" fontWeight={700} sx={{ mb: 1.5 }}>
              Settlements &amp; balance status
            </Typography>
            <SettlementPieChart
              slices={analytics?.settlementSlices ?? []}
              totalSettledPaise={analytics?.totalSettledPaise ?? 0}
              remainingToSettlePaise={analytics?.remainingToSettlePaise ?? 0}
              compact
            />
          </Paper>
        ) : null}
      </Stack>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: 'repeat(2, minmax(0, 1fr))',
            lg: 'repeat(4, minmax(0, 1fr))',
          },
          gap: 2,
        }}
      >
        <Paper
          elevation={0}
          sx={{
            ...billoGlassSurfaceSx,
            p: 2.25,
            borderRadius: 3,
          }}
        >
          <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 1.5 }}>
            <Box
              sx={{
                width: 34,
                height: 34,
                borderRadius: 2,
                display: 'grid',
                placeItems: 'center',
                bgcolor: billoVars.color.status.success.container,
                color: billoVars.color.status.success.onContainer,
              }}
            >
              <ArrowDownwardRoundedIcon fontSize="small" aria-hidden />
            </Box>
            <Typography variant="body2" fontWeight={600} sx={{ color: billoVars.color.text.secondary }}>
              Others owe you
            </Typography>
          </Stack>
          <Typography
            sx={{
              fontSize: '1.375rem',
              lineHeight: 1.25,
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
              color:
                position.totalOwedToMePaise > 0
                  ? billoVars.color.finance.owed
                  : billoVars.color.text.primary,
            }}
          >
            {formatINR(position.totalOwedToMePaise)}
          </Typography>
          <Typography variant="caption" sx={{ color: billoVars.color.text.secondary, mt: 0.5, display: 'block' }}>
            Positive group balances
          </Typography>
        </Paper>

        <Paper
          elevation={0}
          sx={{
            ...billoGlassSurfaceSx,
            p: 2.25,
            borderRadius: 3,
          }}
        >
          <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 1.5 }}>
            <Box
              sx={{
                width: 34,
                height: 34,
                borderRadius: 2,
                display: 'grid',
                placeItems: 'center',
                bgcolor: billoVars.color.status.error.container,
                color: billoVars.color.status.error.onContainer,
              }}
            >
              <ArrowUpwardRoundedIcon fontSize="small" aria-hidden />
            </Box>
            <Typography variant="body2" fontWeight={600} sx={{ color: billoVars.color.text.secondary }}>
              You owe others
            </Typography>
          </Stack>
          <Typography
            sx={{
              fontSize: '1.375rem',
              lineHeight: 1.25,
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
              color:
                position.totalIOwePaise > 0
                  ? billoVars.color.finance.owes
                  : billoVars.color.text.primary,
            }}
          >
            {formatINR(position.totalIOwePaise)}
          </Typography>
          <Typography variant="caption" sx={{ color: billoVars.color.text.secondary, mt: 0.5, display: 'block' }}>
            Balances due to settle
          </Typography>
        </Paper>

        <Paper
          elevation={0}
          sx={{
            ...billoGlassSurfaceSx,
            p: 2.25,
            borderRadius: 3,
          }}
        >
          <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 1.5 }}>
            <Box
              sx={{
                width: 34,
                height: 34,
                borderRadius: 2,
                display: 'grid',
                placeItems: 'center',
                bgcolor: billoVars.color.primary.container,
                color: billoVars.color.primary.onContainer,
              }}
            >
              <PaymentsRoundedIcon fontSize="small" aria-hidden />
            </Box>
            <Typography variant="body2" fontWeight={600} sx={{ color: billoVars.color.text.secondary }}>
              Paid
            </Typography>
          </Stack>
          <Typography
            sx={{
              fontSize: '1.375rem',
              lineHeight: 1.25,
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {formatINR(position.totalPaidPaise)}
          </Typography>
          <Typography variant="caption" sx={{ color: billoVars.color.text.secondary, mt: 0.5, display: 'block' }}>
            Total paid by you
          </Typography>
        </Paper>

        <Paper
          elevation={0}
          sx={{
            ...billoGlassSurfaceSx,
            p: 2.25,
            borderRadius: 3,
          }}
        >
          <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 1.5 }}>
            <Box
              sx={{
                width: 34,
                height: 34,
                borderRadius: 2,
                display: 'grid',
                placeItems: 'center',
                bgcolor: billoVars.color.tertiary.container,
                color: billoVars.color.tertiary.onContainer,
              }}
            >
              <PieChartRoundedIcon fontSize="small" aria-hidden />
            </Box>
            <Typography variant="body2" fontWeight={600} sx={{ color: billoVars.color.text.secondary }}>
              Your share
            </Typography>
          </Stack>
          <Typography
            sx={{
              fontSize: '1.375rem',
              lineHeight: 1.25,
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {formatINR(position.totalSharePaise)}
          </Typography>
          <Typography variant="caption" sx={{ color: billoVars.color.text.secondary, mt: 0.5, display: 'block' }}>
            Your portion of splits
          </Typography>
        </Paper>
      </Box>

      {activeGroups.length > 0 ? (
        <Stack spacing={2}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="h2" component="h2">
                Your active groups
              </Typography>
              <Chip
                size="small"
                label={activeGroups.length}
                sx={{
                  bgcolor: `color-mix(in srgb, ${billoVars.color.surface.raised} 44%, transparent)`,
                  border: `1px solid ${billoVars.color.glass.border}`,
                  fontWeight: 700,
                }}
              />
            </Stack>
            <Button
              component={Link}
              href="/groups"
              size="small"
              endIcon={<ArrowForwardRoundedIcon fontSize="small" />}
              sx={{ color: billoVars.color.primary.main }}
            >
              All groups
            </Button>
          </Stack>

          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: '1fr',
                sm: 'repeat(2, minmax(0, 1fr))',
                lg: 'repeat(3, minmax(0, 1fr))',
              },
              gap: 2,
            }}
          >
            {activeGroups.map((g) => {
              const initial = g.name.trim().charAt(0).toUpperCase() || 'G';
              const gOwed = g.myNetPaise > 0;
              const gOwes = g.myNetPaise < 0;

              return (
                <Paper
                  key={g.id}
                  component={Link}
                  href={`/groups/${g.id}`}
                  elevation={0}
                  sx={{
                    ...billoGlassSurfaceSx,
                    p: 2.5,
                    borderRadius: 3,
                    textDecoration: 'none',
                    color: billoVars.color.text.primary,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 2,
                    transition: 'border-color 150ms ease, transform 150ms ease',
                    '&:hover': {
                      borderColor: billoVars.color.primary.main,
                      transform: 'translateY(-1px)',
                    },
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1.5}>
                    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
                      <Box
                        sx={{
                          width: 40,
                          height: 40,
                          borderRadius: 2.5,
                          display: 'grid',
                          placeItems: 'center',
                          flexShrink: 0,
                          fontFamily: 'var(--font-bricolage), var(--font-inter), sans-serif',
                          fontWeight: 700,
                          fontSize: '1rem',
                          bgcolor: billoVars.color.primary.container,
                          color: billoVars.color.primary.onContainer,
                        }}
                      >
                        {initial}
                      </Box>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography
                          variant="body1"
                          fontWeight={700}
                          noWrap
                          sx={{ color: billoVars.color.text.primary }}
                        >
                          {g.name}
                        </Typography>
                        <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                          {g.activeMemberCount}{' '}
                          {g.activeMemberCount === 1 ? 'member' : 'members'}
                        </Typography>
                      </Box>
                    </Stack>

                    <Chip
                      size="small"
                      label={g.myRole === 'OWNER' ? 'Owner' : 'Member'}
                      sx={{
                        bgcolor: `color-mix(in srgb, ${billoVars.color.surface.raised} 42%, transparent)`,
                        border: `1px solid ${billoVars.color.glass.border}`,
                        fontWeight: 600,
                        flexShrink: 0,
                      }}
                    />
                  </Stack>

                  <Box
                    sx={{
                      px: 1.5,
                      py: 1,
                      borderRadius: 2,
                      bgcolor: gOwed
                        ? billoVars.color.status.success.container
                        : gOwes
                          ? billoVars.color.status.error.container
                          : `color-mix(in srgb, ${billoVars.color.surface.raised} 36%, transparent)`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1,
                    }}
                  >
                    {gOwed ? (
                      <Stack
                        direction="row"
                        spacing={0.5}
                        alignItems="center"
                        sx={{ color: billoVars.color.finance.owed }}
                      >
                        <ArrowDownwardRoundedIcon fontSize="small" aria-hidden />
                        <Typography
                          variant="body2"
                          fontWeight={700}
                          sx={{ fontVariantNumeric: 'tabular-nums' }}
                        >
                          Owed {formatINR(g.myNetPaise)}
                        </Typography>
                      </Stack>
                    ) : gOwes ? (
                      <Stack
                        direction="row"
                        spacing={0.5}
                        alignItems="center"
                        sx={{ color: billoVars.color.finance.owes }}
                      >
                        <ArrowUpwardRoundedIcon fontSize="small" aria-hidden />
                        <Typography
                          variant="body2"
                          fontWeight={700}
                          sx={{ fontVariantNumeric: 'tabular-nums' }}
                        >
                          You owe {formatINR(-g.myNetPaise)}
                        </Typography>
                      </Stack>
                    ) : (
                      <Stack
                        direction="row"
                        spacing={0.5}
                        alignItems="center"
                        sx={{ color: billoVars.color.finance.settled }}
                      >
                        <CheckCircleRoundedIcon fontSize="small" aria-hidden />
                        <Typography variant="body2" fontWeight={600}>
                          All square
                        </Typography>
                      </Stack>
                    )}

                    <ArrowForwardRoundedIcon
                      fontSize="small"
                      sx={{ color: billoVars.color.text.secondary }}
                      aria-hidden
                    />
                  </Box>

                  <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                    sx={{
                      pt: 1.25,
                      borderTop: `1px solid ${billoVars.color.border.subtle}`,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                      Paid <strong>{formatINR(g.myPaidPaise)}</strong>
                    </Typography>
                    <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                      Your share <strong>{formatINR(g.mySharePaise)}</strong>
                    </Typography>
                  </Stack>
                </Paper>
              );
            })}
          </Box>
        </Stack>
      ) : (
        <Paper
          elevation={0}
          sx={{
            p: { xs: 3, sm: 4 },
            borderRadius: 3,
            bgcolor: billoVars.color.surface.raised,
            border: `1px solid ${billoVars.color.border.subtle}`,
            textAlign: 'center',
          }}
        >
          <Stack spacing={1.5} alignItems="center">
            <AccountBalanceWalletRoundedIcon
              sx={{ fontSize: 36, color: billoVars.color.primary.main }}
            />
            <Typography variant="h2" component="h2">
              No active groups yet
            </Typography>
            <Typography variant="body2" sx={{ color: billoVars.color.text.secondary, maxWidth: '42ch' }}>
              Create your first group to start adding shared expenses and tracking who owes whom.
            </Typography>
            <Button
              component={Link}
              href="/groups"
              variant="contained"
              startIcon={<GroupRoundedIcon />}
              sx={{
                mt: 1,
                minHeight: 44,
                bgcolor: billoVars.color.primary.main,
                color: billoVars.color.primary.on,
              }}
            >
              Create or join a group
            </Button>
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
