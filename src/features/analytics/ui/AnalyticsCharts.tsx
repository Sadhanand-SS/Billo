'use client';

import * as React from 'react';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import ArrowDownwardRoundedIcon from '@mui/icons-material/ArrowDownwardRounded';
import ArrowUpwardRoundedIcon from '@mui/icons-material/ArrowUpwardRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import type { GroupSpendingRow } from '@/application/ports/analytics';
import type {
  AnalyticsMemberOption,
  CategoryBreakdownPoint,
  CategoryTimelinePoint,
  MemberAnalyticsRow,
  MonthlyTrendPoint,
  SettlementPieSlice,
} from '@/domain/analytics/analytics';
import { formatINR, toPaise } from '@/domain/money/paise';
import { billoGlassInsetSx, billoVars } from '@/theme/mui/theme';

function formatCompactRupees(paise: number): string {
  const rupees = Math.round(paise / 100);
  if (rupees >= 100_000) {
    const tenths = Math.round((rupees * 10) / 100_000);
    return `₹${Math.floor(tenths / 10)}.${tenths % 10}L`;
  }
  if (rupees >= 1000) {
    const tenths = Math.round((rupees * 10) / 1000);
    return tenths % 10 === 0
      ? `₹${Math.floor(tenths / 10)}k`
      : `₹${Math.floor(tenths / 10)}.${tenths % 10}k`;
  }
  return `₹${rupees}`;
}

function formatBpPercent(bp: number): string {
  const whole = Math.floor(bp / 100);
  const rem = Math.floor((bp % 100) / 10);
  return rem === 0 ? `${whole}%` : `${whole}.${rem}%`;
}

function getSeriesColor(index: number): string {
  return billoVars.color.chart.series[index % billoVars.color.chart.series.length]!;
}

/** SVG bar path with rounded top corners and a crisp flat bottom baseline. */
function topRoundedBarPath(x: number, y: number, w: number, h: number, r: number): string {
  if (h <= 0 || w <= 0) return '';
  const rad = Math.min(r, w / 2, h);
  const bottom = y + h;
  return [
    `M ${x},${bottom}`,
    `L ${x},${y + rad}`,
    `Q ${x},${y} ${x + rad},${y}`,
    `L ${x + w - rad},${y}`,
    `Q ${x + w},${y} ${x + w},${y + rad}`,
    `L ${x + w},${bottom}`,
    'Z',
  ].join(' ');
}

/** Builds a smooth cubic Bezier curve through (x, y) points. */
function smoothCurvePath(pts: ReadonlyArray<{ x: number; y: number }>): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0]!.x},${pts[0]!.y}`;
  let d = `M ${pts[0]!.x},${pts[0]!.y}`;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[i]!;
    const p1 = pts[i + 1]!;
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX},${p0.y} ${midX},${p1.y} ${p1.x},${p1.y}`;
  }
  return d;
}

function smoothAreaPath(pts: ReadonlyArray<{ x: number; y: number }>, baselineY: number): string {
  if (pts.length < 2) return '';
  const curve = smoothCurvePath(pts);
  const last = pts[pts.length - 1]!;
  const first = pts[0]!;
  return `${curve} L ${last.x},${baselineY} L ${first.x},${baselineY} Z`;
}

/**
 * Dynamic Per-User Expense Histogram with Daily/Monthly granularity, flat-bottom top-rounded bars,
 * and floating hover value card.
 */
export function MonthlyTrendChart({
  monthlyData,
  dailyData,
  seriesMembers,
  currentUserId,
  compact = false,
}: {
  monthlyData: MonthlyTrendPoint[];
  dailyData?: MonthlyTrendPoint[];
  seriesMembers: AnalyticsMemberOption[];
  currentUserId: string;
  compact?: boolean;
}) {
  const defaultGranularity =
    monthlyData.length <= 1 && dailyData && dailyData.length > 1 ? 'DAILY' : 'MONTHLY';
  const [granularity, setGranularity] = React.useState<'DAILY' | 'MONTHLY'>(defaultGranularity);
  const [metric, setMetric] = React.useState<'SHARE' | 'PAID'>('SHARE');
  const [viewAs, setViewAs] = React.useState<'CHART' | 'TABLE'>('CHART');
  const [hoveredIdx, setHoveredIdx] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (monthlyData.length <= 1 && dailyData && dailyData.length > 1) {
      setGranularity('DAILY');
    }
  }, [monthlyData.length, dailyData]);

  const data = granularity === 'DAILY' && dailyData && dailyData.length > 0 ? dailyData : monthlyData;

  if (data.length === 0) {
    return (
      <Box
        sx={{
          ...billoGlassInsetSx,
          height: compact ? 210 : 250,
          display: 'grid',
          placeItems: 'center',
          borderRadius: 2.5,
        }}
      >
        <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
          No expense data matches these filters.
        </Typography>
      </Box>
    );
  }

  const usersToPlot = seriesMembers.length > 0 ? seriesMembers : [];
  const seriesCount = 1 + usersToPlot.length;

  const maxVal = Math.max(
    100,
    ...data.flatMap((d) => [
      d.totalPaise,
      ...d.byUser.map((u) => (metric === 'PAID' ? u.paidPaise : u.sharePaise)),
    ]),
  );

  const svgWidth = Math.max(580, data.length * Math.max(92, seriesCount * 24 + 32));
  const svgHeight = compact ? 210 : 250;
  const padLeft = 52;
  const padRight = 20;
  const padTop = 22;
  const padBottom = 32;
  const chartW = svgWidth - padLeft - padRight;
  const chartH = svgHeight - padTop - padBottom;
  const baselineY = padTop + chartH;
  const groupW = chartW / Math.max(data.length, 1);
  const barW = Math.min(22, Math.max(8, Math.floor((groupW * 0.65) / Math.max(seriesCount, 1))));
  const barGap = 4;
  const yTicks = [0, 0.25, 0.5, 0.75, 1];

  const hoveredPoint = hoveredIdx !== null ? data[hoveredIdx] : undefined;
  const hoveredLeftPct =
    hoveredIdx !== null
      ? Math.min(76, Math.max(24, ((padLeft + groupW * hoveredIdx + groupW / 2) / svgWidth) * 100))
      : 50;

  return (
    <Box>
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="center"
        flexWrap="wrap"
        gap={1.25}
        sx={{ mb: 1.5 }}
      >
        <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap alignItems="center">
          <Stack direction="row" spacing={0.75} alignItems="center">
            <Box sx={{ width: 10, height: 10, borderRadius: 0.75, bgcolor: getSeriesColor(0) }} />
            <Typography variant="caption" fontWeight={600} sx={{ color: billoVars.color.text.secondary }}>
              Group total
            </Typography>
          </Stack>
          {usersToPlot.map((u, i) => (
            <Stack key={u.userId} direction="row" spacing={0.75} alignItems="center">
              <Box sx={{ width: 10, height: 10, borderRadius: 0.75, bgcolor: getSeriesColor(i + 1) }} />
              <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                {u.name}
                {u.userId === currentUserId ? ' (you)' : ''}
              </Typography>
            </Stack>
          ))}
        </Stack>

        <Stack direction="row" spacing={1} alignItems="center">
          {dailyData && dailyData.length > 0 ? (
            <ToggleButtonGroup
              exclusive
              size="small"
              value={granularity}
              onChange={(_, val: 'DAILY' | 'MONTHLY' | null) => {
                if (val) {
                  setGranularity(val);
                  setHoveredIdx(null);
                }
              }}
            >
              <ToggleButton value="DAILY" sx={{ textTransform: 'none', py: 0.25, px: 1, fontSize: '0.75rem' }}>
                Daily
              </ToggleButton>
              <ToggleButton value="MONTHLY" sx={{ textTransform: 'none', py: 0.25, px: 1, fontSize: '0.75rem' }}>
                Monthly
              </ToggleButton>
            </ToggleButtonGroup>
          ) : null}

          <ToggleButtonGroup
            exclusive
            size="small"
            value={metric}
            onChange={(_, val: 'SHARE' | 'PAID' | null) => {
              if (val) setMetric(val);
            }}
          >
            <ToggleButton value="SHARE" sx={{ textTransform: 'none', py: 0.25, px: 1, fontSize: '0.75rem' }}>
              Share
            </ToggleButton>
            <ToggleButton value="PAID" sx={{ textTransform: 'none', py: 0.25, px: 1, fontSize: '0.75rem' }}>
              Paid
            </ToggleButton>
          </ToggleButtonGroup>

          <ToggleButtonGroup
            exclusive
            size="small"
            value={viewAs}
            aria-label="Expenses display mode"
            onChange={(_, val: 'CHART' | 'TABLE' | null) => {
              if (val) setViewAs(val);
            }}
          >
            <ToggleButton value="CHART" sx={{ textTransform: 'none', py: 0.25, px: 1, fontSize: '0.75rem' }}>
              Chart
            </ToggleButton>
            <ToggleButton value="TABLE" sx={{ textTransform: 'none', py: 0.25, px: 1, fontSize: '0.75rem' }}>
              Table
            </ToggleButton>
          </ToggleButtonGroup>
        </Stack>
      </Stack>

      {viewAs === 'TABLE' ? (
        <Box sx={{ width: '100%', overflowX: 'auto' }}>
          <Table size="small" aria-label="Expenses by period and member table">
            <TableHead>
              <TableRow>
                <TableCell>Period</TableCell>
                <TableCell align="right">Group total</TableCell>
                {usersToPlot.map((u) => (
                  <TableCell key={u.userId} align="right">
                    {u.name}
                    {u.userId === currentUserId ? ' (you)' : ''}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {data.map((point) => (
                <TableRow key={point.monthKey}>
                  <TableCell>{point.label}</TableCell>
                  <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {formatINR(point.totalPaise)}
                  </TableCell>
                  {usersToPlot.map((u) => {
                    const entry = point.byUser.find((item) => item.userId === u.userId);
                    const val = entry
                      ? metric === 'PAID'
                        ? entry.paidPaise
                        : entry.sharePaise
                      : 0;
                    return (
                      <TableCell key={u.userId} align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                        {formatINR(val)}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      ) : (
      <Box sx={{ position: 'relative', width: '100%' }}>
        {hoveredPoint ? (
          <Paper
            elevation={0}
            role="status"
            sx={{
              position: 'absolute',
              top: 4,
              left: `${hoveredLeftPct}%`,
              transform: 'translateX(-50%)',
              zIndex: 10,
              pointerEvents: 'none',
              px: 1.75,
              py: 1.25,
              minWidth: 210,
              borderRadius: 2.5,
              bgcolor: billoVars.color.chart.tooltipBg,
              border: `1px solid ${billoVars.color.border.default}`,
              boxShadow: billoVars.shadow[2],
            }}
          >
            <Typography variant="caption" fontWeight={700} sx={{ display: 'block', mb: 0.5 }}>
              {hoveredPoint.label}
            </Typography>
            <Stack spacing={0.35}>
              <Stack direction="row" justifyContent="space-between" spacing={2}>
                <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                  Group total
                </Typography>
                <Typography variant="caption" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  {formatINR(hoveredPoint.totalPaise)}
                </Typography>
              </Stack>
              {hoveredPoint.byUser.map((u, idx) => (
                <Stack key={u.userId} direction="row" justifyContent="space-between" spacing={2}>
                  <Stack direction="row" spacing={0.5} alignItems="center">
                    <Box sx={{ width: 8, height: 8, borderRadius: 99, bgcolor: getSeriesColor(idx + 1) }} />
                    <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                      {u.name}
                      {u.userId === currentUserId ? ' (you)' : ''}
                    </Typography>
                  </Stack>
                  <Typography variant="caption" fontWeight={600} sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {formatINR(metric === 'PAID' ? u.paidPaise : u.sharePaise)}
                  </Typography>
                </Stack>
              ))}
            </Stack>
          </Paper>
        ) : null}

        <Box sx={{ width: '100%', overflowX: 'auto' }}>
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            role="img"
            aria-label="Expenses histogram by individual member"
            onMouseLeave={() => setHoveredIdx(null)}
            style={{ width: '100%', height: 'auto', minWidth: data.length > 6 ? 540 : undefined, display: 'block' }}
          >
            {yTicks.map((ratio) => {
              const y = padTop + chartH * (1 - ratio);
              const tickVal = Math.round(maxVal * ratio);
              return (
                <g key={ratio}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={svgWidth - padRight}
                    y2={y}
                    stroke={billoVars.color.chart.grid}
                    strokeDasharray={ratio === 0 ? undefined : '4 4'}
                    strokeWidth={1}
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="11"
                    fill={billoVars.color.chart.axis}
                  >
                    {formatCompactRupees(tickVal)}
                  </text>
                </g>
              );
            })}

            {data.map((point, idx) => {
              const cx = padLeft + groupW * idx + groupW / 2;
              const clusterW = barW * seriesCount + barGap * Math.max(0, seriesCount - 1);
              const startX = cx - clusterW / 2;
              const isHovered = hoveredIdx === idx;
              const dimOthers = hoveredIdx !== null && !isHovered;

              const hTotal = Math.max(point.totalPaise > 0 ? 4 : 0, (point.totalPaise / maxVal) * chartH);

              return (
                <g
                  key={point.monthKey}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onClick={() => setHoveredIdx(isHovered ? null : idx)}
                  style={{ cursor: 'pointer', opacity: dimOthers ? 0.45 : 1, transition: 'opacity 140ms ease' }}
                >
                  <rect
                    x={padLeft + groupW * idx + 4}
                    y={padTop}
                    width={Math.max(16, groupW - 8)}
                    height={chartH}
                    rx={8}
                    fill={isHovered ? billoVars.color.action.hover : 'transparent'}
                  />
                  {hTotal > 0 ? (
                    <path
                      d={topRoundedBarPath(startX, baselineY - hTotal, barW, hTotal, 4)}
                      fill={getSeriesColor(0)}
                    />
                  ) : null}
                  {usersToPlot.map((u, uIdx) => {
                    const userEntry = point.byUser.find((item) => item.userId === u.userId);
                    const val = userEntry
                      ? metric === 'PAID'
                        ? userEntry.paidPaise
                        : userEntry.sharePaise
                      : 0;
                    const hUser = Math.max(val > 0 ? 4 : 0, (val / maxVal) * chartH);
                    if (hUser <= 0) return null;
                    return (
                      <path
                        key={u.userId}
                        d={topRoundedBarPath(
                          startX + (barW + barGap) * (uIdx + 1),
                          baselineY - hUser,
                          barW,
                          hUser,
                          4,
                        )}
                        fill={getSeriesColor(uIdx + 1)}
                      />
                    );
                  })}
                  <text
                    x={cx}
                    y={svgHeight - 8}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight={isHovered ? 700 : 500}
                    fill={isHovered ? billoVars.color.text.primary : billoVars.color.chart.axis}
                  >
                    {point.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </Box>
      </Box>
      )}
    </Box>
  );
}

/**
 * Smooth Category Trend Line Graph (cubic Bezier curves + gradient area fill + floating hover card),
 * paired with ranked category breakdown bars below. Zero pie charts for categories.
 */
export function CategoryLineChart({
  timeline,
  categories,
  seriesMembers,
  currentUserId,
  compact = false,
}: {
  timeline: CategoryTimelinePoint[];
  categories: CategoryBreakdownPoint[];
  seriesMembers: AnalyticsMemberOption[];
  currentUserId: string;
  compact?: boolean;
}) {
  const [lineMode, setLineMode] = React.useState<'BY_CATEGORY' | 'BY_USER'>('BY_CATEGORY');
  const [viewAs, setViewAs] = React.useState<'CHART' | 'TABLE'>('CHART');
  const [hoveredIdx, setHoveredIdx] = React.useState<number | null>(null);
  const gradPrefix = React.useId().replace(/:/g, '');

  if (timeline.length === 0 || categories.length === 0) {
    return (
      <Box
        sx={{
          ...billoGlassInsetSx,
          height: compact ? 210 : 250,
          display: 'grid',
          placeItems: 'center',
          borderRadius: 2.5,
        }}
      >
        <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
          No category spending matches these filters.
        </Typography>
      </Box>
    );
  }

  const topCategories = categories.slice(0, 5);
  const usersToPlot = seriesMembers;

  const seriesList =
    lineMode === 'BY_CATEGORY'
      ? topCategories.map((c, idx) => ({
          id: c.category,
          label: c.label,
          color: getSeriesColor(idx),
          values: timeline.map((t) => t.byCategory[c.category] ?? 0),
        }))
      : [
          {
            id: '__total__',
            label: 'Total spending',
            color: getSeriesColor(0),
            values: timeline.map((t) => t.totalPaise),
          },
          ...usersToPlot.map((u, idx) => ({
            id: u.userId,
            label: `${u.name}${u.userId === currentUserId ? ' (you)' : ''}`,
            color: getSeriesColor(idx + 1),
            values: timeline.map((t) => t.byUserShare[u.userId] ?? 0),
          })),
        ];

  const maxVal = Math.max(
    100,
    ...seriesList.flatMap((s) => s.values),
  );

  const svgWidth = Math.max(520, timeline.length * 80);
  const svgHeight = compact ? 190 : 225;
  const padLeft = 52;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 30;
  const chartW = svgWidth - padLeft - padRight;
  const chartH = svgHeight - padTop - padBottom;
  const baselineY = padTop + chartH;
  const stepW = timeline.length > 1 ? chartW / (timeline.length - 1) : 0;

  const xForIdx = (idx: number) => (timeline.length === 1 ? padLeft + chartW / 2 : padLeft + stepW * idx);
  const yForVal = (val: number) => padTop + chartH - (val / maxVal) * chartH;
  const yTicks = [0, 0.25, 0.5, 0.75, 1];

  const hoveredPoint = hoveredIdx !== null ? timeline[hoveredIdx] : undefined;
  const hoveredLeftPct =
    hoveredIdx !== null
      ? Math.min(76, Math.max(24, (xForIdx(hoveredIdx) / svgWidth) * 100))
      : 50;

  return (
    <Box>
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="center"
        flexWrap="wrap"
        gap={1.25}
        sx={{ mb: 1.5 }}
      >
        <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap alignItems="center">
          {seriesList.map((s) => (
            <Stack key={s.id} direction="row" spacing={0.75} alignItems="center">
              <Box sx={{ width: 14, height: 3, borderRadius: 99, bgcolor: s.color }} />
              <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                {s.label}
              </Typography>
            </Stack>
          ))}
        </Stack>

        <Stack direction="row" spacing={1} alignItems="center">
          <ToggleButtonGroup
            exclusive
            size="small"
            value={lineMode}
            onChange={(_, val: 'BY_CATEGORY' | 'BY_USER' | null) => {
              if (val) setLineMode(val);
            }}
          >
            <ToggleButton value="BY_CATEGORY" sx={{ textTransform: 'none', py: 0.25, px: 1, fontSize: '0.75rem' }}>
              By category
            </ToggleButton>
            <ToggleButton value="BY_USER" sx={{ textTransform: 'none', py: 0.25, px: 1, fontSize: '0.75rem' }}>
              By user
            </ToggleButton>
          </ToggleButtonGroup>

          <ToggleButtonGroup
            exclusive
            size="small"
            value={viewAs}
            aria-label="Categories display mode"
            onChange={(_, val: 'CHART' | 'TABLE' | null) => {
              if (val) setViewAs(val);
            }}
          >
            <ToggleButton value="CHART" sx={{ textTransform: 'none', py: 0.25, px: 1, fontSize: '0.75rem' }}>
              Chart
            </ToggleButton>
            <ToggleButton value="TABLE" sx={{ textTransform: 'none', py: 0.25, px: 1, fontSize: '0.75rem' }}>
              Table
            </ToggleButton>
          </ToggleButtonGroup>
        </Stack>
      </Stack>

      {viewAs === 'TABLE' ? (
        <Box sx={{ width: '100%', overflowX: 'auto' }}>
          <Table size="small" aria-label="Categories spending table">
            <TableHead>
              <TableRow>
                <TableCell>Period</TableCell>
                {seriesList.map((s) => (
                  <TableCell key={s.id} align="right">
                    {s.label}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {timeline.map((t, tIdx) => (
                <TableRow key={t.dateKey}>
                  <TableCell>{t.label}</TableCell>
                  {seriesList.map((s) => (
                    <TableCell key={s.id} align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                      {formatINR(s.values[tIdx] ?? 0)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      ) : (
      <Box sx={{ position: 'relative', width: '100%' }}>
        {hoveredPoint && hoveredIdx !== null ? (
          <Paper
            elevation={0}
            role="status"
            sx={{
              position: 'absolute',
              top: 4,
              left: `${hoveredLeftPct}%`,
              transform: 'translateX(-50%)',
              zIndex: 10,
              pointerEvents: 'none',
              px: 1.75,
              py: 1.25,
              minWidth: 205,
              borderRadius: 2.5,
              bgcolor: billoVars.color.chart.tooltipBg,
              border: `1px solid ${billoVars.color.border.default}`,
              boxShadow: billoVars.shadow[2],
            }}
          >
            <Typography variant="caption" fontWeight={700} sx={{ display: 'block', mb: 0.5 }}>
              {hoveredPoint.label}
            </Typography>
            <Stack spacing={0.3}>
              {seriesList.map((s) => (
                <Stack key={s.id} direction="row" justifyContent="space-between" spacing={2}>
                  <Stack direction="row" spacing={0.5} alignItems="center">
                    <Box sx={{ width: 8, height: 8, borderRadius: 99, bgcolor: s.color }} />
                    <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                      {s.label}
                    </Typography>
                  </Stack>
                  <Typography variant="caption" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {formatINR(s.values[hoveredIdx] ?? 0)}
                  </Typography>
                </Stack>
              ))}
            </Stack>
          </Paper>
        ) : null}

        <Box sx={{ width: '100%', overflowX: 'auto' }}>
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            role="img"
            aria-label="Category spending trend line graph"
            onMouseLeave={() => setHoveredIdx(null)}
            style={{ width: '100%', height: 'auto', minWidth: timeline.length > 7 ? 520 : undefined, display: 'block' }}
          >
            <defs>
              {seriesList.map((s, idx) => (
                <linearGradient key={s.id} id={`${gradPrefix}-g-${idx}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={s.color} stopOpacity={0.01} />
                </linearGradient>
              ))}
            </defs>

            {yTicks.map((ratio) => {
              const y = padTop + chartH * (1 - ratio);
              const tickVal = Math.round(maxVal * ratio);
              return (
                <g key={ratio}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={svgWidth - padRight}
                    y2={y}
                    stroke={billoVars.color.chart.grid}
                    strokeDasharray={ratio === 0 ? undefined : '4 4'}
                    strokeWidth={1}
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="11"
                    fill={billoVars.color.chart.axis}
                  >
                    {formatCompactRupees(tickVal)}
                  </text>
                </g>
              );
            })}

            {seriesList.map((s, sIdx) => {
              const pts = s.values.map((v, idx) => ({ x: xForIdx(idx), y: yForVal(v) }));
              const areaD = smoothAreaPath(pts, baselineY);
              const lineD = smoothCurvePath(pts);
              return (
                <g key={s.id}>
                  {areaD ? <path d={areaD} fill={`url(#${gradPrefix}-g-${sIdx})`} /> : null}
                  {lineD ? (
                    <path
                      d={lineD}
                      fill="none"
                      stroke={s.color}
                      strokeWidth={2.75}
                      strokeLinecap="round"
                    />
                  ) : null}
                </g>
              );
            })}

            {timeline.map((pt, idx) => {
              const cx = xForIdx(idx);
              const isHovered = hoveredIdx === idx;
              const hitW = timeline.length === 1 ? chartW : Math.max(28, stepW * 0.9);
              return (
                <g
                  key={pt.dateKey}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onClick={() => setHoveredIdx(isHovered ? null : idx)}
                  style={{ cursor: 'pointer' }}
                >
                  <rect
                    x={cx - hitW / 2}
                    y={padTop}
                    width={hitW}
                    height={chartH}
                    fill="transparent"
                  />
                  {isHovered ? (
                    <line
                      x1={cx}
                      y1={padTop}
                      x2={cx}
                      y2={baselineY}
                      stroke={billoVars.color.border.default}
                      strokeDasharray="3 3"
                    />
                  ) : null}
                  {seriesList.map((s) => (
                    <circle
                      key={s.id}
                      cx={cx}
                      cy={yForVal(s.values[idx] ?? 0)}
                      r={isHovered ? 5.5 : 3.5}
                      fill={s.color}
                      stroke={billoVars.color.surface.raised}
                      strokeWidth={2}
                    />
                  ))}
                  <text
                    x={cx}
                    y={svgHeight - 8}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight={isHovered ? 700 : 500}
                    fill={isHovered ? billoVars.color.text.primary : billoVars.color.chart.axis}
                  >
                    {pt.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </Box>
      </Box>
      )}

      {!compact ? (
        <Stack spacing={1} sx={{ mt: 2, pt: 1.5, borderTop: `1px solid ${billoVars.color.border.subtle}` }}>
          {categories.map((cat, idx) => (
            <Stack
              key={cat.category}
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              spacing={1.5}
            >
              <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
                <Box
                  sx={{
                    width: 8,
                    height: 8,
                    borderRadius: 99,
                    flexShrink: 0,
                    bgcolor: getSeriesColor(idx),
                  }}
                />
                <Typography variant="caption" fontWeight={600} noWrap>
                  {cat.label}
                </Typography>
              </Stack>
              <Typography
                variant="caption"
                sx={{ color: billoVars.color.text.secondary, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}
              >
                {formatINR(cat.totalPaise)} ({formatBpPercent(cat.percentBp)}) · Your share{' '}
                {formatINR(cat.mySharePaise)}
              </Typography>
            </Stack>
          ))}
        </Stack>
      ) : null}
    </Box>
  );
}

/**
 * Designer-grade Donut/Pie Chart used exclusively for Settlements.
 * Uses padded SVG viewBox so hovered segments never enlarge past the SVG margin.
 */
export function SettlementPieChart({
  slices,
  totalSettledPaise,
  remainingToSettlePaise,
  compact = false,
}: {
  slices: SettlementPieSlice[];
  totalSettledPaise: number;
  remainingToSettlePaise: number;
  compact?: boolean;
}) {
  const [hoveredIdx, setHoveredIdx] = React.useState<number | null>(null);
  const totalDenom = totalSettledPaise + remainingToSettlePaise;

  if (slices.length === 0 || totalDenom === 0) {
    return (
      <Box
        sx={{
          ...billoGlassInsetSx,
          height: compact ? 180 : 210,
          display: 'grid',
          placeItems: 'center',
          borderRadius: 2.5,
        }}
      >
        <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
          All balances are settled or no settlements exist yet.
        </Typography>
      </Box>
    );
  }

  const size = compact ? 172 : 204;
  const strokeWidth = compact ? 20 : 24;
  const hoverStrokeExtra = 5;
  // Padded margin inside viewBox keeps hovered stroke strictly inside bounds
  const margin = hoverStrokeExtra + 6;
  const radius = (size - strokeWidth - margin * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const gapPx = slices.length > 1 ? 3 : 0;

  let cumulativeFraction = 0;
  const segments = slices.map((s, idx) => {
    const fraction = s.amountPaise / totalDenom;
    const rawLen = fraction * circumference;
    const dashLen = Math.max(0, rawLen - gapPx);
    const dashOffset = -cumulativeFraction * circumference;
    cumulativeFraction += fraction;
    const color =
      s.kind === 'REMAINING'
        ? billoVars.color.finance.owes
        : getSeriesColor(idx === 0 ? 1 : idx + 1);
    return { ...s, color, dashLen, dashOffset };
  });

  const activeSlice = hoveredIdx !== null ? segments[hoveredIdx] : undefined;

  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      spacing={3}
      alignItems="center"
      justifyContent="space-between"
    >
      <Box
        sx={{
          position: 'relative',
          width: size,
          height: size,
          flexShrink: 0,
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label="Settlements status pie chart"
          onMouseLeave={() => setHoveredIdx(null)}
          style={{ transform: 'rotate(-90deg)', overflow: 'visible' }}
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={billoVars.color.surface.sunken}
            strokeWidth={strokeWidth}
          />
          {segments.map((s, idx) => {
            const isHovered = hoveredIdx === idx;
            const dimOthers = hoveredIdx !== null && !isHovered;
            return (
              <circle
                key={s.key}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={s.color}
                strokeWidth={isHovered ? strokeWidth + hoverStrokeExtra : strokeWidth}
                strokeDasharray={`${s.dashLen} ${circumference}`}
                strokeDashoffset={s.dashOffset}
                onMouseEnter={() => setHoveredIdx(idx)}
                onClick={() => setHoveredIdx(isHovered ? null : idx)}
                style={{
                  cursor: 'pointer',
                  opacity: dimOthers ? 0.45 : 1,
                  transition: 'stroke-width 150ms ease, opacity 150ms ease',
                }}
              />
            );
          })}
        </svg>

        <Box
          sx={{
            position: 'absolute',
            inset: strokeWidth + margin + 8,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            pointerEvents: 'none',
          }}
        >
          <Typography
            variant="caption"
            noWrap
            sx={{ color: billoVars.color.text.secondary, maxWidth: '100%' }}
          >
            {activeSlice
              ? activeSlice.kind === 'REMAINING'
                ? 'Outstanding'
                : 'Settled'
              : 'Total volume'}
          </Typography>
          <Typography
            variant="body1"
            fontWeight={700}
            sx={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {formatINR(activeSlice ? activeSlice.amountPaise : totalDenom)}
          </Typography>
          {activeSlice ? (
            <Typography variant="caption" fontWeight={600} sx={{ color: activeSlice.color }}>
              {formatBpPercent(activeSlice.percentBp)}
            </Typography>
          ) : null}
        </Box>
      </Box>

      <Stack spacing={1.25} sx={{ flex: 1, width: '100%', minWidth: 0 }}>
        {segments.map((s, idx) => {
          const isHovered = hoveredIdx === idx;
          const pct = Math.round((s.amountPaise * 100) / totalDenom);
          return (
            <Box
              key={s.key}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              sx={{
                p: 1.25,
                borderRadius: 2.5,
                bgcolor: isHovered
                  ? billoVars.color.action.hover
                  : `color-mix(in srgb, ${billoVars.color.surface.raised} 36%, transparent)`,
                border: `1px solid ${
                  isHovered ? billoVars.color.border.default : billoVars.color.glass.border
                }`,
                cursor: 'pointer',
                transition: 'background-color 140ms ease, border-color 140ms ease',
              }}
            >
              <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1.5}>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
                  <Box
                    sx={{
                      width: 10,
                      height: 10,
                      borderRadius: 99,
                      flexShrink: 0,
                      bgcolor: s.color,
                    }}
                  />
                  <Typography variant="body2" fontWeight={600} noWrap>
                    {s.label}
                  </Typography>
                </Stack>
                <Typography
                  variant="body2"
                  fontWeight={700}
                  sx={{ fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}
                >
                  {formatINR(s.amountPaise)} · {formatBpPercent(s.percentBp)}
                </Typography>
              </Stack>
              <Box
                aria-hidden
                sx={{
                  mt: 0.75,
                  height: 4,
                  borderRadius: 99,
                  bgcolor: billoVars.color.surface.raised,
                  overflow: 'hidden',
                }}
              >
                <Box sx={{ width: `${pct}%`, height: '100%', bgcolor: s.color, borderRadius: 99 }} />
              </Box>
            </Box>
          );
        })}
      </Stack>
    </Stack>
  );
}

export function MemberPaidVsShareChart({
  members,
  currentUserId,
  totalSpendingPaise,
}: {
  members: MemberAnalyticsRow[];
  currentUserId: string;
  totalSpendingPaise: number;
}) {
  const [hoveredId, setHoveredId] = React.useState<string | null>(null);

  if (members.length === 0) {
    return (
      <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
        No member spending data matches these filters.
      </Typography>
    );
  }

  const maxVal = Math.max(100, ...members.flatMap((m) => [m.paidPaise, m.sharePaise]));

  return (
    <Stack spacing={2.25}>
      <Stack direction="row" spacing={2}>
        <Stack direction="row" spacing={0.75} alignItems="center">
          <Box sx={{ width: 10, height: 10, borderRadius: 0.75, bgcolor: getSeriesColor(0) }} />
          <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
            Paid
          </Typography>
        </Stack>
        <Stack direction="row" spacing={0.75} alignItems="center">
          <Box sx={{ width: 10, height: 10, borderRadius: 0.75, bgcolor: getSeriesColor(1) }} />
          <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
            Share (assigned)
          </Typography>
        </Stack>
      </Stack>

      <Stack spacing={1.5}>
        {members.map((m) => {
          const paidPct = Math.round((m.paidPaise * 100) / maxVal);
          const sharePct = Math.round((m.sharePaise * 100) / maxVal);
          const diff = m.paidMinusSharePaise;
          const isHovered = hoveredId === m.userId;
          return (
            <Box
              key={m.userId}
              onMouseEnter={() => setHoveredId(m.userId)}
              onMouseLeave={() => setHoveredId(null)}
              sx={{
                p: 1,
                borderRadius: 2,
                bgcolor: isHovered ? billoVars.color.action.hover : 'transparent',
                transition: 'background-color 120ms ease',
              }}
            >
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                justifyContent="space-between"
                alignItems={{ xs: 'flex-start', sm: 'center' }}
                spacing={0.5}
                sx={{ mb: 0.75 }}
              >
                <Typography variant="body2" fontWeight={600}>
                  {m.name}
                  {m.userId === currentUserId ? ' (you)' : ''}
                </Typography>
                <Typography
                  variant="caption"
                  sx={{
                    fontVariantNumeric: 'tabular-nums',
                    color:
                      diff > 0
                        ? billoVars.color.finance.owed
                        : diff < 0
                          ? billoVars.color.finance.owes
                          : billoVars.color.text.secondary,
                    fontWeight: 600,
                  }}
                >
                  Paid minus share: {diff > 0 ? '+' : diff < 0 ? '−' : ''}
                  {formatINR(toPaise(Math.abs(diff)))}
                </Typography>
              </Stack>

              <Stack spacing={0.5}>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Box
                    sx={{
                      flex: 1,
                      height: 10,
                      borderRadius: 99,
                      bgcolor: `color-mix(in srgb, ${billoVars.color.text.primary} 12%, transparent)`,
                      overflow: 'hidden',
                    }}
                  >
                    <Box
                      sx={{
                        width: `${paidPct}%`,
                        height: '100%',
                        bgcolor: getSeriesColor(0),
                        borderRadius: 99,
                      }}
                    />
                  </Box>
                  <Typography
                    variant="caption"
                    sx={{ minWidth: 92, textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}
                  >
                    Paid {formatINR(m.paidPaise)}
                  </Typography>
                </Stack>

                <Stack direction="row" spacing={1} alignItems="center">
                  <Box
                    sx={{
                      flex: 1,
                      height: 10,
                      borderRadius: 99,
                      bgcolor: `color-mix(in srgb, ${billoVars.color.text.primary} 12%, transparent)`,
                      overflow: 'hidden',
                    }}
                  >
                    <Box
                      sx={{
                        width: `${sharePct}%`,
                        height: '100%',
                        bgcolor: getSeriesColor(1),
                        borderRadius: 99,
                      }}
                    />
                  </Box>
                  <Typography
                    variant="caption"
                    sx={{ minWidth: 92, textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: billoVars.color.text.secondary }}
                  >
                    Share {formatINR(m.sharePaise)}
                  </Typography>
                </Stack>
              </Stack>
            </Box>
          );
        })}
      </Stack>

      <Paper
        elevation={0}
        sx={{
          ...billoGlassInsetSx,
          px: 1.5,
          py: 1,
          borderRadius: 2,
          display: 'flex',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 1,
        }}
      >
        <Typography variant="caption" fontWeight={700}>
          Total across filtered view (INV-12)
        </Typography>
        <Typography variant="caption" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>
          Σ Paid = {formatINR(totalSpendingPaise)} · Σ Shares = {formatINR(totalSpendingPaise)}
        </Typography>
      </Paper>
    </Stack>
  );
}

export function GroupSpendingAndBalancesChart({
  groups,
}: {
  groups: GroupSpendingRow[];
}) {
  if (groups.length === 0) {
    return (
      <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
        No groups to compare yet.
      </Typography>
    );
  }

  const maxSpend = Math.max(100, ...groups.map((g) => g.totalSpendingPaise));

  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
        <Stack direction="row" spacing={0.75} alignItems="center">
          <Box sx={{ width: 10, height: 10, borderRadius: 0.75, bgcolor: getSeriesColor(0) }} />
          <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
            Group total spending
          </Typography>
        </Stack>
        <Stack direction="row" spacing={0.75} alignItems="center">
          <Box sx={{ width: 10, height: 10, borderRadius: 0.75, bgcolor: getSeriesColor(2) }} />
          <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
            Your share
          </Typography>
        </Stack>
      </Stack>

      <Stack spacing={1.75}>
        {groups.map((g) => {
          const totalPct = Math.round((g.totalSpendingPaise * 100) / maxSpend);
          const sharePct = Math.round((g.mySharePaise * 100) / maxSpend);
          return (
            <Box key={g.groupId}>
              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                spacing={1}
                sx={{ mb: 0.75 }}
              >
                <Typography variant="body2" fontWeight={600} noWrap>
                  {g.groupName}
                </Typography>

                <Chip
                  size="small"
                  icon={
                    g.myNetAllTimePaise > 0 ? (
                      <ArrowDownwardRoundedIcon fontSize="small" />
                    ) : g.myNetAllTimePaise < 0 ? (
                      <ArrowUpwardRoundedIcon fontSize="small" />
                    ) : (
                      <CheckCircleRoundedIcon fontSize="small" />
                    )
                  }
                  label={
                    g.myNetAllTimePaise > 0
                      ? `All-time owed ${formatINR(g.myNetAllTimePaise)}`
                      : g.myNetAllTimePaise < 0
                        ? `All-time owe ${formatINR(-g.myNetAllTimePaise)}`
                        : 'All square'
                  }
                  sx={{
                    fontVariantNumeric: 'tabular-nums',
                    fontWeight: 600,
                    bgcolor:
                      g.myNetAllTimePaise > 0
                        ? billoVars.color.status.success.container
                        : g.myNetAllTimePaise < 0
                          ? billoVars.color.status.error.container
                          : `color-mix(in srgb, ${billoVars.color.surface.raised} 36%, transparent)`,
                    color:
                      g.myNetAllTimePaise > 0
                        ? billoVars.color.finance.owed
                        : g.myNetAllTimePaise < 0
                          ? billoVars.color.finance.owes
                          : billoVars.color.finance.settled,
                  }}
                />
              </Stack>

              <Stack spacing={0.5}>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Box
                    sx={{
                      flex: 1,
                      height: 10,
                      borderRadius: 99,
                      bgcolor: `color-mix(in srgb, ${billoVars.color.text.primary} 12%, transparent)`,
                      overflow: 'hidden',
                    }}
                  >
                    <Box
                      sx={{
                        width: `${totalPct}%`,
                        height: '100%',
                        bgcolor: getSeriesColor(0),
                        borderRadius: 99,
                      }}
                    />
                  </Box>
                  <Typography
                    variant="caption"
                    sx={{ minWidth: 96, textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}
                  >
                    {formatINR(g.totalSpendingPaise)}
                  </Typography>
                </Stack>

                <Stack direction="row" spacing={1} alignItems="center">
                  <Box
                    sx={{
                      flex: 1,
                      height: 10,
                      borderRadius: 99,
                      bgcolor: `color-mix(in srgb, ${billoVars.color.text.primary} 12%, transparent)`,
                      overflow: 'hidden',
                    }}
                  >
                    <Box
                      sx={{
                        width: `${sharePct}%`,
                        height: '100%',
                        bgcolor: getSeriesColor(2),
                        borderRadius: 99,
                      }}
                    />
                  </Box>
                  <Typography
                    variant="caption"
                    sx={{ minWidth: 96, textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: billoVars.color.text.secondary }}
                  >
                    Share {formatINR(g.mySharePaise)}
                  </Typography>
                </Stack>
              </Stack>
            </Box>
          );
        })}
      </Stack>
    </Stack>
  );
}
