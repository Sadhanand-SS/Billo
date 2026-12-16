'use client';

import * as React from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import InsightsRoundedIcon from '@mui/icons-material/InsightsRounded';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import type { AnalyticsReport } from '@/application/ports/analytics';
import {
  ANALYTICS_PRESET_LABELS,
  type AnalyticsDatePreset,
  type AnalyticsFilterCriteria,
  computePureAnalytics,
  filterExpensesByCriteria,
} from '@/domain/analytics/analytics';
import { formatINR, toPaise } from '@/domain/money/paise';
import { getAnalyticsReportAction } from '@/features/analytics/actions';
import { billoGlassCardSx, billoGlassSurfaceSx, billoVars } from '@/theme/mui/theme';
import {
  CategoryLineChart,
  GroupSpendingAndBalancesChart,
  MemberPaidVsShareChart,
  MonthlyTrendChart,
  SettlementPieChart,
} from './AnalyticsCharts';
import {
  type ChartFilterDraft,
  ChartFilterControls,
  EMPTY_CHART_FILTER_DRAFT,
  countActiveOverrides,
  resolveDraftToCriteria,
} from './CombinationFilterBar';

const GLOBAL_PRESETS: AnalyticsDatePreset[] = [
  'THIS_MONTH',
  'LAST_MONTH',
  'LAST_3_MONTHS',
  'THIS_YEAR',
  'ALL_TIME',
  'CUSTOM',
];

export function AnalyticsView({
  initialReport,
  currentUserId,
  todayIst,
  lockedGroupId,
  refreshSignal,
}: {
  initialReport: AnalyticsReport;
  currentUserId: string;
  todayIst: string;
  lockedGroupId?: string;
  refreshSignal?: string;
}) {
  const [report, setReport] = React.useState<AnalyticsReport>(initialReport);
  const [selectedGroupId, setSelectedGroupId] = React.useState<string>(lockedGroupId ?? '');
  const [globalDraft, setGlobalDraft] = React.useState<ChartFilterDraft>({
    ...EMPTY_CHART_FILTER_DRAFT,
    preset: 'ALL_TIME',
  });

  // Independent per-chart combination filters
  const [histogramDraft, setHistogramDraft] = React.useState<ChartFilterDraft>(
    EMPTY_CHART_FILTER_DRAFT,
  );
  const [categoryDraft, setCategoryDraft] = React.useState<ChartFilterDraft>(
    EMPTY_CHART_FILTER_DRAFT,
  );
  const [memberDraft, setMemberDraft] = React.useState<ChartFilterDraft>(
    EMPTY_CHART_FILTER_DRAFT,
  );
  const [settlementDraft, setSettlementDraft] = React.useState<ChartFilterDraft>(
    EMPTY_CHART_FILTER_DRAFT,
  );
  const [groupDraft, setGroupDraft] = React.useState<ChartFilterDraft>(
    EMPTY_CHART_FILTER_DRAFT,
  );

  const [loading, setLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const prevSignal = React.useRef(refreshSignal);

  const refreshFromServer = React.useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await getAnalyticsReportAction({
        preset: 'ALL_TIME',
        groupId: lockedGroupId || undefined,
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setReport(res.data);
    } catch {
      // Ignore transient fetch errors during navigation or reloads.
    } finally {
      setLoading(false);
    }
  }, [lockedGroupId]);

  React.useEffect(() => {
    setReport(initialReport);
  }, [initialReport]);

  React.useEffect(() => {
    if (prevSignal.current !== refreshSignal) {
      prevSignal.current = refreshSignal;
      void refreshFromServer();
    }
  }, [refreshSignal, refreshFromServer]);

  const activeGroupFilter = lockedGroupId ?? selectedGroupId;

  const scopedMembers = React.useMemo(() => {
    if (!activeGroupFilter) {
      return report.availableMembers;
    }
    return report.availableMembers.filter((m) => m.groupIds.includes(activeGroupFilter));
  }, [report.availableMembers, activeGroupFilter]);

  const globalCriteria: AnalyticsFilterCriteria = React.useMemo(
    () =>
      resolveDraftToCriteria(globalDraft, todayIst, {
        groupId: activeGroupFilter || undefined,
      }),
    [globalDraft, todayIst, activeGroupFilter],
  );

  const globalSummary = React.useMemo(
    () =>
      computePureAnalytics({
        members: scopedMembers,
        expenses: report.rawExpenses,
        settlements: report.rawSettlements,
        actorUserId: currentUserId,
        criteria: globalCriteria,
      }),
    [scopedMembers, report.rawExpenses, report.rawSettlements, currentUserId, globalCriteria],
  );

  const histogramSummary = React.useMemo(() => {
    if (countActiveOverrides(histogramDraft) === 0) return globalSummary;
    return computePureAnalytics({
      members: scopedMembers,
      expenses: report.rawExpenses,
      settlements: report.rawSettlements,
      actorUserId: currentUserId,
      criteria: resolveDraftToCriteria(histogramDraft, todayIst, globalCriteria),
    });
  }, [
    histogramDraft,
    globalSummary,
    scopedMembers,
    report.rawExpenses,
    report.rawSettlements,
    currentUserId,
    todayIst,
    globalCriteria,
  ]);

  const categorySummary = React.useMemo(() => {
    if (countActiveOverrides(categoryDraft) === 0) return globalSummary;
    return computePureAnalytics({
      members: scopedMembers,
      expenses: report.rawExpenses,
      settlements: report.rawSettlements,
      actorUserId: currentUserId,
      criteria: resolveDraftToCriteria(categoryDraft, todayIst, globalCriteria),
    });
  }, [
    categoryDraft,
    globalSummary,
    scopedMembers,
    report.rawExpenses,
    report.rawSettlements,
    currentUserId,
    todayIst,
    globalCriteria,
  ]);

  const memberSummary = React.useMemo(() => {
    if (countActiveOverrides(memberDraft) === 0) return globalSummary;
    return computePureAnalytics({
      members: scopedMembers,
      expenses: report.rawExpenses,
      settlements: report.rawSettlements,
      actorUserId: currentUserId,
      criteria: resolveDraftToCriteria(memberDraft, todayIst, globalCriteria),
    });
  }, [
    memberDraft,
    globalSummary,
    scopedMembers,
    report.rawExpenses,
    report.rawSettlements,
    currentUserId,
    todayIst,
    globalCriteria,
  ]);

  const settlementSummary = React.useMemo(() => {
    if (countActiveOverrides(settlementDraft) === 0) return globalSummary;
    return computePureAnalytics({
      members: scopedMembers,
      expenses: report.rawExpenses,
      settlements: report.rawSettlements,
      actorUserId: currentUserId,
      criteria: resolveDraftToCriteria(settlementDraft, todayIst, globalCriteria),
    });
  }, [
    settlementDraft,
    globalSummary,
    scopedMembers,
    report.rawExpenses,
    report.rawSettlements,
    currentUserId,
    todayIst,
    globalCriteria,
  ]);

  const groupRows = React.useMemo(() => {
    const criteria = resolveDraftToCriteria(groupDraft, todayIst, {
      ...globalCriteria,
      groupId: undefined,
    });
    const filteredExps = filterExpensesByCriteria(report.rawExpenses, criteria);
    const allTimeNetByGroup = new Map(
      report.groupSpending.map((g) => [g.groupId, g.myNetAllTimePaise]),
    );
    return report.groups.map((g) => {
      const exps = filteredExps.filter((e) => e.groupId === g.id);
      let totalSpendingPaise = 0;
      let myPaidPaise = 0;
      let mySharePaise = 0;
      for (const e of exps) {
        totalSpendingPaise += e.amountPaise;
        if (e.payerUserId === currentUserId) myPaidPaise += e.amountPaise;
        const mySplit = e.splits.find((s) => s.userId === currentUserId);
        if (mySplit) mySharePaise += mySplit.sharePaise;
      }
      return {
        groupId: g.id,
        groupName: g.name,
        totalSpendingPaise,
        myPaidPaise,
        mySharePaise,
        myNetAllTimePaise: allTimeNetByGroup.get(g.id) ?? 0,
      };
    });
  }, [
    groupDraft,
    todayIst,
    globalCriteria,
    report.rawExpenses,
    report.groupSpending,
    report.groups,
    currentUserId,
  ]);

  const diff = globalSummary.myPaidMinusSharePaise;
  const hasAnyGlobalFilter =
    Boolean(selectedGroupId && !lockedGroupId) ||
    globalDraft.preset !== 'ALL_TIME' ||
    globalDraft.memberUserIds.length > 0 ||
    globalDraft.categories.length > 0 ||
    Boolean(globalDraft.minAmountText || globalDraft.maxAmountText);

  function resetAllFilters() {
    if (!lockedGroupId) setSelectedGroupId('');
    setGlobalDraft({ ...EMPTY_CHART_FILTER_DRAFT, preset: 'ALL_TIME' });
    setHistogramDraft(EMPTY_CHART_FILTER_DRAFT);
    setCategoryDraft(EMPTY_CHART_FILTER_DRAFT);
    setMemberDraft(EMPTY_CHART_FILTER_DRAFT);
    setSettlementDraft(EMPTY_CHART_FILTER_DRAFT);
    setGroupDraft(EMPTY_CHART_FILTER_DRAFT);
  }

  return (
    <Stack spacing={3}>
      {!lockedGroupId ? (
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={1.5}
        >
          <Box>
            <Typography variant="h1" component="h1">
              Analytics
            </Typography>
            <Typography variant="body2" sx={{ color: billoVars.color.text.secondary, mt: 0.5 }}>
              Interactive per-user histograms, category line graphs, settlement pie breakdown, and combination filters.
            </Typography>
          </Box>
          {loading ? <CircularProgress size={22} aria-label="Updating analytics" /> : null}
        </Stack>
      ) : null}

      <Paper
        elevation={0}
        sx={{
          ...billoGlassCardSx,
          p: { xs: 2, sm: 2.5 },
          borderRadius: 3,
        }}
      >
        <Stack spacing={2}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'stretch', md: 'center' }}
            spacing={2}
          >
            <Stack
              direction="row"
              spacing={0.5}
              flexWrap="wrap"
              useFlexGap
              sx={{
                p: 0.5,
                borderRadius: 2.5,
                bgcolor: billoVars.color.surface.base,
                border: `1px solid ${billoVars.color.border.subtle}`,
              }}
            >
              {GLOBAL_PRESETS.map((key) => {
                const selected = globalDraft.preset === key;
                return (
                  <Button
                    key={key}
                    size="small"
                    onClick={() => setGlobalDraft((prev) => ({ ...prev, preset: key }))}
                    sx={{
                      minHeight: 34,
                      px: 1.5,
                      borderRadius: 2,
                      textTransform: 'none',
                      fontWeight: selected ? 700 : 500,
                      bgcolor: selected ? billoVars.color.primary.container : 'transparent',
                      color: selected
                        ? billoVars.color.primary.onContainer
                        : billoVars.color.text.secondary,
                      '&:hover': {
                        bgcolor: selected
                          ? billoVars.color.primary.container
                          : billoVars.color.action.hover,
                      },
                    }}
                  >
                    {ANALYTICS_PRESET_LABELS[key]}
                  </Button>
                );
              })}
            </Stack>

            <Stack direction="row" spacing={1.25} alignItems="center" flexWrap="wrap">
              {!lockedGroupId && report.groups.length > 0 ? (
                <TextField
                  select
                  size="small"
                  label="Group"
                  value={selectedGroupId}
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                  sx={{ minWidth: 200 }}
                >
                  <MenuItem value="">All groups</MenuItem>
                  {report.groups.map((g) => (
                    <MenuItem key={g.id} value={g.id}>
                      {g.name}
                    </MenuItem>
                  ))}
                </TextField>
              ) : null}

              {loading ? <CircularProgress size={18} aria-label="Updating analytics" /> : null}

              {hasAnyGlobalFilter ? (
                <Button
                  size="small"
                  startIcon={<RestartAltRoundedIcon fontSize="small" />}
                  onClick={resetAllFilters}
                >
                  Reset all
                </Button>
              ) : null}
            </Stack>
          </Stack>

          <ChartFilterControls
            draft={globalDraft}
            onChange={setGlobalDraft}
            members={scopedMembers}
            todayIst={todayIst}
            compactToggle={false}
            showDateSelect={false}
          />
        </Stack>
      </Paper>

      {errorMsg ? (
        <Alert severity="error" icon={<ErrorOutlineRoundedIcon fontSize="inherit" />} role="alert">
          {errorMsg}
        </Alert>
      ) : null}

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
          <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
            Total group spending
          </Typography>
          <Typography sx={{ fontSize: '1.375rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums', mt: 0.5 }}>
            {formatINR(globalSummary.totalSpendingPaise)}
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
          <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
            Paid
          </Typography>
          <Typography sx={{ fontSize: '1.375rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums', mt: 0.5 }}>
            {formatINR(globalSummary.myPaidPaise)}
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
          <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
            Your share
          </Typography>
          <Typography sx={{ fontSize: '1.375rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums', mt: 0.5 }}>
            {formatINR(globalSummary.mySharePaise)}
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
          <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
            Paid minus share
          </Typography>
          <Typography
            sx={{
              fontSize: '1.375rem',
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
              mt: 0.5,
              color:
                diff > 0
                  ? billoVars.color.finance.owed
                  : diff < 0
                    ? billoVars.color.finance.owes
                    : billoVars.color.finance.settled,
            }}
          >
            {diff > 0 ? '+' : diff < 0 ? '−' : ''}
            {formatINR(toPaise(Math.abs(diff)))}
          </Typography>
        </Paper>
      </Box>

      {report.rawExpenses.length === 0 && report.rawSettlements.length === 0 ? (
        <Paper
          elevation={0}
          sx={{
            ...billoGlassCardSx,
            p: { xs: 3, sm: 4 },
            borderRadius: 3,
            textAlign: 'center',
          }}
        >
          <Stack spacing={1.25} alignItems="center">
            <InsightsRoundedIcon sx={{ fontSize: 36, color: billoVars.color.primary.main }} />
            <Typography variant="h2" component="h2">
              No spending data yet
            </Typography>
            <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
              Add expenses or record settlements in a group to unlock your charts.
            </Typography>
          </Stack>
        </Paper>
      ) : (
        <>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', lg: '1.2fr 1fr' },
              gap: 2.5,
            }}
          >
            <Paper
              elevation={0}
              sx={{
                ...billoGlassCardSx,
                p: { xs: 2, sm: 2.5 },
                borderRadius: 3,
              }}
            >
              <Stack spacing={1} sx={{ mb: 1.5 }}>
                <Typography variant="h2" component="h2">
                  Expenses histogram by user
                </Typography>
                <ChartFilterControls
                  title="histogram"
                  draft={histogramDraft}
                  onChange={setHistogramDraft}
                  members={scopedMembers}
                  todayIst={todayIst}
                />
              </Stack>
              <MonthlyTrendChart
                monthlyData={histogramSummary.monthlyTrend}
                dailyData={histogramSummary.dailyTrend}
                seriesMembers={histogramSummary.activeSeriesMembers}
                currentUserId={currentUserId}
              />
            </Paper>

            <Paper
              elevation={0}
              sx={{
                ...billoGlassCardSx,
                p: { xs: 2, sm: 2.5 },
                borderRadius: 3,
              }}
            >
              <Stack spacing={1} sx={{ mb: 1.5 }}>
                <Typography variant="h2" component="h2">
                  Categories line graph
                </Typography>
                <ChartFilterControls
                  title="category"
                  draft={categoryDraft}
                  onChange={setCategoryDraft}
                  members={scopedMembers}
                  todayIst={todayIst}
                />
              </Stack>
              <CategoryLineChart
                timeline={categorySummary.categoryTimeline}
                categories={categorySummary.categoryBreakdown}
                seriesMembers={categorySummary.activeSeriesMembers}
                currentUserId={currentUserId}
              />
            </Paper>
          </Box>

          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' },
              gap: 2.5,
            }}
          >
            <Paper
              elevation={0}
              sx={{
                ...billoGlassCardSx,
                p: { xs: 2, sm: 2.5 },
                borderRadius: 3,
              }}
            >
              <Stack spacing={1} sx={{ mb: 2 }}>
                <Typography variant="h2" component="h2">
                  Paid vs assigned share per user
                </Typography>
                <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                  Adjusts dynamically as members join or leave. Settlements are excluded from spending.
                </Typography>
                <ChartFilterControls
                  title="member"
                  draft={memberDraft}
                  onChange={setMemberDraft}
                  members={scopedMembers}
                  todayIst={todayIst}
                />
              </Stack>
              <MemberPaidVsShareChart
                members={memberSummary.memberBreakdown}
                currentUserId={currentUserId}
                totalSpendingPaise={memberSummary.totalSpendingPaise}
              />
            </Paper>

            <Paper
              elevation={0}
              sx={{
                ...billoGlassCardSx,
                p: { xs: 2, sm: 2.5 },
                borderRadius: 3,
              }}
            >
              <Stack spacing={1} sx={{ mb: 2 }}>
                <Typography variant="h2" component="h2">
                  Settlements breakdown
                </Typography>
                <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                  Filtered repayments recorded vs Outstanding now (all time). Pie charts apply strictly to settlements.
                </Typography>
                <ChartFilterControls
                  title="settlements"
                  draft={settlementDraft}
                  onChange={setSettlementDraft}
                  members={scopedMembers}
                  todayIst={todayIst}
                  hideCategories
                />
              </Stack>
              <SettlementPieChart
                slices={settlementSummary.settlementSlices}
                totalSettledPaise={settlementSummary.totalSettledPaise}
                remainingToSettlePaise={settlementSummary.remainingToSettlePaise}
              />
            </Paper>
          </Box>

          {!activeGroupFilter && report.groups.length > 0 ? (
            <Paper
              elevation={0}
              sx={{
                ...billoGlassCardSx,
                p: { xs: 2, sm: 2.5 },
                borderRadius: 3,
              }}
            >
              <Stack spacing={1} sx={{ mb: 2 }}>
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="baseline"
                  flexWrap="wrap"
                  gap={1}
                >
                  <Typography variant="h2" component="h2">
                    Group-wise spending &amp; balances
                  </Typography>
                  <Typography
                    variant="caption"
                    fontWeight={700}
                    sx={{ color: billoVars.color.text.secondary, fontVariantNumeric: 'tabular-nums' }}
                  >
                    Info total net: {report.allTimeNetTotalPaise > 0 ? '+' : report.allTimeNetTotalPaise < 0 ? '−' : ''}
                    {formatINR(toPaise(Math.abs(report.allTimeNetTotalPaise)))}
                  </Typography>
                </Stack>
                <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                  All-time net balances ignore date filters; settlements happen per group.
                </Typography>
                <ChartFilterControls
                  title="group"
                  draft={groupDraft}
                  onChange={setGroupDraft}
                  members={scopedMembers}
                  todayIst={todayIst}
                />
              </Stack>
              <GroupSpendingAndBalancesChart groups={groupRows} />
            </Paper>
          ) : null}
        </>
      )}
    </Stack>
  );
}
