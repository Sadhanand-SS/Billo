'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ArchiveOutlinedIcon from '@mui/icons-material/ArchiveOutlined';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DeleteSweepOutlinedIcon from '@mui/icons-material/DeleteSweepOutlined';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import FilterListRoundedIcon from '@mui/icons-material/FilterListRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import RestoreRoundedIcon from '@mui/icons-material/RestoreRounded';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  type ExpenseCategoryValue,
} from '@/domain/expenses/categories';
import { computeNetBalances } from '@/domain/ledger/net-balances';
import { formatINR } from '@/domain/money/paise';
import { formatBpAsPercent } from '@/domain/splits/split-engine';
import {
  type SerializedExpenseItem,
  type SerializedExpenseList,
  archiveAllExpensesAction,
  clearAllExpensesAction,
  listExpensesAction,
  unarchiveAllExpensesAction,
  unarchiveExpenseAction,
} from '@/features/expenses/actions';
import { computeExpensesBulkState } from '@/features/expenses/bulk-state';
import { formatNetDeltaSummary } from '@/features/money/format-net-delta';
import { billoGlassCardSx, billoGlassInsetSx, billoGlassSurfaceSx, billoVars } from '@/theme/mui/theme';
import { type ActiveMemberOption, AddExpenseDialog } from './AddExpenseDialog';
import { DeleteExpenseDialog } from './DeleteExpenseDialog';
import { ExpenseHistoryDialog } from './ExpenseHistoryDialog';

function formatMonthHeading(yyyyMm: string): string {
  const [y, m] = yyyyMm.split('-').map((n) => Number.parseInt(n, 10));
  if (!y || !m) return yyyyMm;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

function formatDateLabel(yyyyMmDd: string): string {
  const [y, m, d] = yyyyMmDd.split('-').map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return yyyyMmDd;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function splitMethodBadge(item: SerializedExpenseItem): string {
  const count = item.splits.length;
  const people = count === 1 ? '1 person' : `${count} people`;
  if (item.splitMethod === 'EQUAL') return `Equal · ${people}`;
  if (item.splitMethod === 'EXACT') return `Exact · ${people}`;
  return `Percentage · ${people}`;
}

export function ExpensesTabPanel({
  groupId,
  groupName,
  currentUserId,
  activeMembers,
  allMembers,
  canMutate,
  isOwner = false,
  todayIst,
  initialData,
  refreshSignal,
  liveSettlementCount = 0,
  archivedSettlementCount = 0,
  openBalancePaise = 0,
  hasUnsettledBalances = false,
  onGoToMembers,
  onFeedback,
}: {
  groupId: string;
  groupName: string;
  currentUserId: string;
  activeMembers: ActiveMemberOption[];
  allMembers: ActiveMemberOption[];
  canMutate: boolean;
  isOwner?: boolean;
  todayIst: string;
  initialData: SerializedExpenseList;
  refreshSignal?: string;
  liveSettlementCount?: number;
  archivedSettlementCount?: number;
  openBalancePaise?: number;
  hasUnsettledBalances?: boolean;
  onGoToMembers: () => void;
  onFeedback?: (severity: 'success' | 'error', message: string) => void;
}) {
  const router = useRouter();
  const [isRefreshing, startRefreshing] = React.useTransition();
  const [data, setData] = React.useState<SerializedExpenseList>(initialData);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingExpense, setEditingExpense] = React.useState<SerializedExpenseItem | null>(null);
  const [deletingExpense, setDeletingExpense] = React.useState<SerializedExpenseItem | null>(null);
  const [historyExpense, setHistoryExpense] = React.useState<{ id: string; title: string } | null>(null);
  const [expandedId, setExpandedId] = React.useState<string | null>(null);

  const memberNameMap = React.useMemo(
    () => new Map(allMembers.map((m) => [m.userId, m.name])),
    [allMembers],
  );

  const [showFilters, setShowFilters] = React.useState(false);
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');
  const [category, setCategory] = React.useState<string>('');
  const [memberUserId, setMemberUserId] = React.useState('');
  const [filtering, setFiltering] = React.useState(false);
  const [filterError, setFilterError] = React.useState<string | null>(null);
  const [confirmBulk, setConfirmBulk] = React.useState<'ARCHIVE' | 'CLEAR' | null>(null);
  const [clearConfirmName, setClearConfirmName] = React.useState('');
  const [clearExpected, setClearExpected] = React.useState<{
    activeExpenses: number;
    liveSettlements: number;
  } | null>(null);
  const [bulkBusy, setBulkBusy] = React.useState(false);
  const [bulkError, setBulkError] = React.useState<string | null>(null);
  const [showArchived, setShowArchived] = React.useState(false);
  const [restoringId, setRestoringId] = React.useState<string | null>(null);
  const [restoringCandidate, setRestoringCandidate] =
    React.useState<SerializedExpenseItem | null>(null);

  const hasActiveFilters = Boolean(fromDate || toDate || category || memberUserId);
  const prevRefreshSignal = React.useRef(refreshSignal);
  const {
    groupActiveCount,
    groupActiveTotalPaise,
    hasGroupSettlements,
    hasAnyArchived,
    resetBlockedByArchived,
    clearBlockedByOrphanedArchivedSettlements,
    clearAllBlockedByUnsettled,
    canResetOrphanedSettlements,
  } = computeExpensesBulkState({
    unfilteredActiveCount: initialData.expenses.length,
    unfilteredTotalPaise: initialData.totalPaise,
    unfilteredArchivedCount: initialData.archivedExpenses.length,
    archivedSettlementCount,
    liveSettlementCount,
    hasUnsettledBalances,
  });

  function openBulkDialog(mode: 'ARCHIVE' | 'CLEAR') {
    setBulkError(null);
    if (mode === 'CLEAR') {
      setClearConfirmName('');
      setClearExpected({
        activeExpenses: groupActiveCount,
        liveSettlements: liveSettlementCount,
      });
    }
    setConfirmBulk(mode);
  }

  React.useEffect(() => {
    if (!hasActiveFilters) {
      setData(initialData);
    }
  }, [initialData, hasActiveFilters]);

  const applyFilters = React.useCallback(
    async (next?: {
      fromDate?: string;
      toDate?: string;
      category?: string;
      memberUserId?: string;
    }) => {
      const f = next ?? { fromDate, toDate, category, memberUserId };
      setFilterError(null);
      setFiltering(true);
      try {
        const res = await listExpensesAction({
          groupId,
          fromDate: f.fromDate || undefined,
          toDate: f.toDate || undefined,
          category: (f.category || undefined) as ExpenseCategoryValue | undefined,
          memberUserId: f.memberUserId || undefined,
        });
        if (!res.ok) {
          setFilterError(res.message);
          return;
        }
        setData(res.data);
      } finally {
        setFiltering(false);
      }
    },
    [groupId, fromDate, toDate, category, memberUserId],
  );

  React.useEffect(() => {
    if (prevRefreshSignal.current !== refreshSignal) {
      prevRefreshSignal.current = refreshSignal;
      if (hasActiveFilters) {
        void applyFilters();
      }
    }
  }, [refreshSignal, hasActiveFilters, applyFilters]);

  function handleClearFilters() {
    setFromDate('');
    setToDate('');
    setCategory('');
    setMemberUserId('');
    void applyFilters({ fromDate: '', toDate: '', category: '', memberUserId: '' });
  }

  const { myPaidPaise, mySharePaise } = React.useMemo(() => {
    let paid = 0;
    let share = 0;
    for (const item of data.expenses) {
      if (item.payerUserId === currentUserId) {
        paid += item.amountPaise;
      }
      const mySplit = item.splits.find((s) => s.userId === currentUserId);
      if (mySplit) {
        share += mySplit.sharePaise;
      }
    }
    return { myPaidPaise: paid, mySharePaise: share };
  }, [data.expenses, currentUserId]);

  const refreshExpensesView = React.useCallback(
    (severity?: 'success' | 'error', message?: string) => {
      if (hasActiveFilters) {
        void applyFilters();
      }
      if (severity && message && onFeedback) {
        onFeedback(severity, message);
      }
      startRefreshing(() => {
        router.refresh();
      });
    },
    [hasActiveFilters, applyFilters, onFeedback, router],
  );

  const groupedByMonth = React.useMemo(() => {
    const groups = new Map<string, SerializedExpenseItem[]>();
    for (const item of data.expenses) {
      const monthKey = item.expenseDate.slice(0, 7);
      const bucket = groups.get(monthKey) ?? [];
      bucket.push(item);
      groups.set(monthKey, bucket);
    }
    return [...groups.entries()];
  }, [data.expenses]);

  return (
    <Stack spacing={2.5}>
      <Paper
        elevation={0}
        sx={{
          ...billoGlassSurfaceSx,
          p: { xs: 2, sm: 2.5 },
          borderRadius: 3,
        }}
      >
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'stretch', md: 'center' }}
          spacing={2.5}
        >
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: 'repeat(3, minmax(0, 1fr))',
                sm: 'repeat(3, minmax(120px, auto))',
              },
              gap: { xs: 1.5, sm: 3 },
              alignItems: 'end',
            }}
          >
            <Box>
              <Typography
                variant="caption"
                sx={{ color: billoVars.color.text.secondary, display: 'block', mb: 0.25 }}
              >
                {hasActiveFilters ? 'Filtered total' : 'Group total'}
              </Typography>
              <Typography
                sx={{
                  fontSize: { xs: '1.125rem', sm: '1.375rem' },
                  lineHeight: 1.25,
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatINR(data.totalPaise)}
              </Typography>
            </Box>

            <Box
              sx={{
                pl: { xs: 1.5, sm: 3 },
                borderLeft: `1px solid ${billoVars.color.border.subtle}`,
              }}
            >
              <Typography
                variant="caption"
                sx={{ color: billoVars.color.text.secondary, display: 'block', mb: 0.25 }}
              >
                Paid
              </Typography>
              <Typography
                sx={{
                  fontSize: { xs: '1.125rem', sm: '1.375rem' },
                  lineHeight: 1.25,
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatINR(myPaidPaise)}
              </Typography>
            </Box>

            <Box
              sx={{
                pl: { xs: 1.5, sm: 3 },
                borderLeft: `1px solid ${billoVars.color.border.subtle}`,
              }}
            >
              <Typography
                variant="caption"
                sx={{ color: billoVars.color.text.secondary, display: 'block', mb: 0.25 }}
              >
                Your share
              </Typography>
              <Typography
                sx={{
                  fontSize: { xs: '1.125rem', sm: '1.375rem' },
                  lineHeight: 1.25,
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatINR(mySharePaise)}
              </Typography>
            </Box>
          </Box>

          <Stack direction="row" spacing={1.25} alignItems="center" flexWrap="wrap" useFlexGap>
            {isRefreshing ? <CircularProgress size={18} aria-label="Updating expenses" /> : null}
            <Button
              variant="outlined"
              startIcon={
                filtering ? <CircularProgress size={16} /> : <FilterListRoundedIcon />
              }
              endIcon={showFilters ? <ExpandLessRoundedIcon /> : <ExpandMoreRoundedIcon />}
              onClick={() => setShowFilters((v) => !v)}
              sx={{ minHeight: 44 }}
            >
              Filter{hasActiveFilters ? ' (active)' : ''}
            </Button>

            {canMutate ? (
              <>
                <Button
                  variant="outlined"
                  disabled={groupActiveCount === 0 || bulkBusy}
                  startIcon={<ArchiveOutlinedIcon />}
                  onClick={() => openBulkDialog('ARCHIVE')}
                  sx={{ minHeight: 44 }}
                >
                  Archive all
                </Button>
                {isOwner ? (
                  <Tooltip
                    title={
                      resetBlockedByArchived
                        ? 'Restore archived expenses or settlements before resetting leftover settlements.'
                        : clearBlockedByOrphanedArchivedSettlements
                          ? 'Archived settlements remain without matching archived expenses. Run Restore all before clearing.'
                          : clearAllBlockedByUnsettled
                            ? 'Record settlements until all balances reach ₹0.00 before clearing expenses.'
                            : canResetOrphanedSettlements
                              ? 'Void leftover settlements so all group balances return to ₹0.00'
                              : 'Clear settled expenses from this group'
                    }
                  >
                    <span>
                      <Button
                        variant="outlined"
                        color="error"
                        disabled={
                          resetBlockedByArchived ||
                          clearBlockedByOrphanedArchivedSettlements ||
                          (!canResetOrphanedSettlements &&
                            (groupActiveCount === 0 || clearAllBlockedByUnsettled)) ||
                          bulkBusy
                        }
                        startIcon={<DeleteSweepOutlinedIcon />}
                        onClick={() => openBulkDialog('CLEAR')}
                        sx={{ minHeight: 44 }}
                      >
                        {canResetOrphanedSettlements ? 'Reset settlements' : 'Clear all'}
                      </Button>
                    </span>
                  </Tooltip>
                ) : null}
                <Button
                  variant="contained"
                  startIcon={<AddRoundedIcon />}
                  onClick={() => setDialogOpen(true)}
                  sx={{
                    minHeight: 44,
                    bgcolor: billoVars.color.primary.main,
                    color: billoVars.color.primary.on,
                  }}
                >
                  Add expense
                </Button>
              </>
            ) : null}
          </Stack>
        </Stack>

        <Collapse in={showFilters}>
          <Divider sx={{ my: 2, borderColor: billoVars.color.border.subtle }} />
          <Stack spacing={2}>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: {
                  xs: '1fr',
                  sm: 'repeat(2, minmax(0, 1fr))',
                  md: 'repeat(4, minmax(0, 1fr))',
                },
                gap: 1.5,
              }}
            >
              <TextField
                type="date"
                label="From"
                size="small"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                slotProps={{ inputLabel: { shrink: true }, input: { sx: { fontSize: '1rem' } } }}
              />
              <TextField
                type="date"
                label="To"
                size="small"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                slotProps={{ inputLabel: { shrink: true }, input: { sx: { fontSize: '1rem' } } }}
              />
              <TextField
                select
                label="Category"
                size="small"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                slotProps={{ input: { sx: { fontSize: '1rem' } } }}
              >
                <MenuItem value="">All categories</MenuItem>
                {EXPENSE_CATEGORIES.map((cat) => (
                  <MenuItem key={cat} value={cat}>
                    {EXPENSE_CATEGORY_LABELS[cat]}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                label="Member"
                size="small"
                value={memberUserId}
                onChange={(e) => setMemberUserId(e.target.value)}
                slotProps={{ input: { sx: { fontSize: '1rem' } } }}
              >
                <MenuItem value="">All members</MenuItem>
                {allMembers.map((m) => (
                  <MenuItem key={m.userId} value={m.userId}>
                    {m.name}
                  </MenuItem>
                ))}
              </TextField>
            </Box>

            <Stack direction="row" spacing={1.5}>
              <Button
                variant="contained"
                size="small"
                disabled={filtering}
                startIcon={filtering ? <CircularProgress size={14} color="inherit" /> : undefined}
                onClick={() => void applyFilters()}
                sx={{
                  minHeight: 40,
                  bgcolor: billoVars.color.primary.main,
                  color: billoVars.color.primary.on,
                }}
              >
                Apply filters
              </Button>
              {hasActiveFilters ? (
                <Button size="small" onClick={handleClearFilters} disabled={filtering} sx={{ minHeight: 40 }}>
                  Clear
                </Button>
              ) : null}
            </Stack>
          </Stack>
        </Collapse>
      </Paper>

      {filterError ? (
        <Alert severity="error" icon={<ErrorOutlineRoundedIcon fontSize="inherit" />} role="alert">
          {filterError}
        </Alert>
      ) : null}

      {canMutate && isOwner && canResetOrphanedSettlements ? (
        <Alert
          severity="warning"
          action={
            <Button
              size="small"
              color="inherit"
              variant="outlined"
              disabled={bulkBusy}
              onClick={() => openBulkDialog('CLEAR')}
            >
              Reset settlements
            </Button>
          }
        >
          Expenses are cleared, while active settlement records still keep group balances non-zero.
          Reset those settlements to bring all members back to ₹0.00.
        </Alert>
      ) : null}

      {groupedByMonth.length === 0 ? (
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
            <ReceiptLongRoundedIcon sx={{ fontSize: 36, color: billoVars.color.primary.main }} />
            <Typography variant="h2" component="h2">
              {hasActiveFilters ? 'No expenses match these filters' : 'No expenses yet'}
            </Typography>
            <Typography variant="body2" sx={{ color: billoVars.color.text.secondary, maxWidth: '42ch' }}>
              {hasActiveFilters
                ? 'Try clearing or widening your date, category, or member filter.'
                : 'No expenses yet. Add the first one and Billo will do the maths.'}
            </Typography>
            <Stack direction="row" spacing={1.5} sx={{ pt: 1 }}>
              {hasActiveFilters ? (
                <Button variant="outlined" onClick={handleClearFilters} sx={{ minHeight: 44 }}>
                  Clear filters
                </Button>
              ) : canMutate ? (
                <>
                  <Button
                    variant="contained"
                    startIcon={<AddRoundedIcon />}
                    onClick={() => setDialogOpen(true)}
                    sx={{
                      minHeight: 44,
                      bgcolor: billoVars.color.primary.main,
                      color: billoVars.color.primary.on,
                    }}
                  >
                    Add expense
                  </Button>
                  {activeMembers.length <= 1 ? (
                    <Button variant="outlined" onClick={onGoToMembers} sx={{ minHeight: 44 }}>
                      Invite friends
                    </Button>
                  ) : null}
                </>
              ) : null}
            </Stack>
          </Stack>
        </Paper>
      ) : (
        <Stack spacing={2.5}>
          {groupedByMonth.map(([monthKey, items]) => (
            <Box key={monthKey}>
              <Typography
                variant="subtitle2"
                sx={{ color: billoVars.color.text.secondary, mb: 1, fontWeight: 600 }}
              >
                {formatMonthHeading(monthKey)}
              </Typography>
              <Paper
                elevation={0}
                sx={{
                  borderRadius: 3,
                  bgcolor: billoVars.color.surface.raised,
                  border: `1px solid ${billoVars.color.border.subtle}`,
                  overflow: 'hidden',
                }}
              >
                <Stack divider={<Divider sx={{ borderColor: billoVars.color.border.subtle }} />}>
                  {items.map((item) => {
                    const isOpen = expandedId === item.id;
                    const mySplit = item.splits.find((s) => s.userId === currentUserId);
                    const iconLetter = item.description.trim().charAt(0).toUpperCase() || 'E';
                    return (
                      <Box key={item.id} sx={{ p: { xs: 2, sm: 2.5 } }}>
                        <Box
                          component="button"
                          type="button"
                          onClick={() => setExpandedId(isOpen ? null : item.id)}
                          aria-expanded={isOpen}
                          sx={{
                            width: '100%',
                            textAlign: 'left',
                            background: 'none',
                            border: 0,
                            p: 0,
                            cursor: 'pointer',
                            color: 'inherit',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 2,
                          }}
                        >
                          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0, flex: 1 }}>
                            <Box
                              aria-hidden
                              sx={{
                                width: 40,
                                height: 40,
                                borderRadius: 2.5,
                                display: { xs: 'none', sm: 'grid' },
                                placeItems: 'center',
                                flexShrink: 0,
                                fontFamily: 'var(--font-bricolage), var(--font-inter), sans-serif',
                                fontWeight: 700,
                                fontSize: '1rem',
                                bgcolor: billoVars.color.primary.container,
                                color: billoVars.color.primary.onContainer,
                              }}
                            >
                              {iconLetter}
                            </Box>

                            <Box sx={{ minWidth: 0 }}>
                              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                                <Typography variant="body1" fontWeight={700} sx={{ wordBreak: 'break-word' }}>
                                  {item.description}
                                </Typography>
                                <Chip
                                  size="small"
                                  label={EXPENSE_CATEGORY_LABELS[item.category]}
                                  sx={{
                                    height: 22,
                                    fontSize: '0.72rem',
                                    fontWeight: 600,
                                    bgcolor: billoVars.color.secondary.container,
                                    color: billoVars.color.secondary.onContainer,
                                  }}
                                />
                                {item.version > 1 ? (
                                  <Chip
                                    size="small"
                                    label="Edited"
                                    sx={{
                                      height: 22,
                                      fontSize: '0.72rem',
                                      bgcolor: billoVars.color.surface.base,
                                      border: `1px solid ${billoVars.color.border.subtle}`,
                                      color: billoVars.color.text.secondary,
                                      fontWeight: 600,
                                    }}
                                  />
                                ) : null}
                              </Stack>
                              <Typography
                                variant="caption"
                                sx={{ color: billoVars.color.text.secondary, display: 'block', mt: 0.4 }}
                              >
                                {item.payerUserId === currentUserId ? 'You' : item.payerName} paid ·{' '}
                                {formatDateLabel(item.expenseDate)} · {splitMethodBadge(item)}
                              </Typography>
                            </Box>
                          </Stack>

                          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ flexShrink: 0 }}>
                            <Box sx={{ textAlign: 'right' }}>
                              <Typography
                                variant="body1"
                                fontWeight={700}
                                sx={{ fontVariantNumeric: 'tabular-nums', lineHeight: 1.25 }}
                              >
                                {formatINR(item.amountPaise)}
                              </Typography>
                              <Typography
                                variant="caption"
                                sx={{
                                  display: 'block',
                                  mt: 0.25,
                                  fontVariantNumeric: 'tabular-nums',
                                  color: billoVars.color.text.secondary,
                                }}
                              >
                                {mySplit
                                  ? `Your share: ${formatINR(mySplit.sharePaise)}`
                                  : 'Not in split'}
                              </Typography>
                            </Box>
                            <Box
                              aria-hidden
                              sx={{
                                width: 32,
                                height: 32,
                                borderRadius: 99,
                                display: 'grid',
                                placeItems: 'center',
                                bgcolor: billoVars.color.surface.base,
                                border: `1px solid ${billoVars.color.border.subtle}`,
                                color: billoVars.color.text.secondary,
                              }}
                            >
                              {isOpen ? (
                                <ExpandLessRoundedIcon fontSize="small" />
                              ) : (
                                <ExpandMoreRoundedIcon fontSize="small" />
                              )}
                            </Box>
                          </Stack>
                        </Box>

                        <Collapse in={isOpen}>
                          <Box
                            sx={{
                              mt: 2,
                              p: { xs: 1.5, sm: 2 },
                              borderRadius: 2.5,
                              bgcolor: billoVars.color.surface.base,
                              border: `1px solid ${billoVars.color.border.subtle}`,
                            }}
                          >
                            <Stack
                              direction="row"
                              justifyContent="space-between"
                              alignItems="center"
                              sx={{ mb: 1.25 }}
                            >
                              <Typography
                                variant="caption"
                                sx={{ color: billoVars.color.text.secondary, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}
                              >
                                Participant shares
                              </Typography>
                              <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                                {item.splits.length} {item.splits.length === 1 ? 'person' : 'people'}
                              </Typography>
                            </Stack>

                            <Box
                              sx={{
                                display: 'grid',
                                gridTemplateColumns: {
                                  xs: '1fr',
                                  sm: 'repeat(2, minmax(0, 1fr))',
                                  md: 'repeat(3, minmax(0, 1fr))',
                                },
                                gap: 1.25,
                              }}
                            >
                              {item.splits.map((s) => {
                                const initial = s.userName.trim().charAt(0).toUpperCase() || 'U';
                                const isPayer = s.userId === item.payerUserId;
                                return (
                                  <Box
                                    key={s.userId}
                                    sx={{
                                      px: 1.5,
                                      py: 1.125,
                                      borderRadius: 2,
                                      bgcolor: billoVars.color.surface.raised,
                                      border: `1px solid ${billoVars.color.border.subtle}`,
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'center',
                                      gap: 1.25,
                                    }}
                                  >
                                    <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
                                      <Box
                                        aria-hidden
                                        sx={{
                                          width: 28,
                                          height: 28,
                                          borderRadius: 99,
                                          display: 'grid',
                                          placeItems: 'center',
                                          flexShrink: 0,
                                          fontSize: '0.75rem',
                                          fontWeight: 700,
                                          bgcolor: isPayer
                                            ? billoVars.color.status.success.container
                                            : billoVars.color.surface.base,
                                          color: isPayer
                                            ? billoVars.color.status.success.onContainer
                                            : billoVars.color.text.secondary,
                                          border: `1px solid ${billoVars.color.border.subtle}`,
                                        }}
                                      >
                                        {initial}
                                      </Box>
                                      <Box sx={{ minWidth: 0 }}>
                                        <Typography variant="body2" fontWeight={600} noWrap>
                                          {s.userName}
                                          {s.userId === currentUserId ? ' (you)' : ''}
                                        </Typography>
                                        <Typography
                                          variant="caption"
                                          sx={{ color: billoVars.color.text.secondary, display: 'block', lineHeight: 1.1 }}
                                        >
                                          {isPayer ? 'Paid bill' : 'Split share'}
                                          {s.inputBp !== null ? ` · ${formatBpAsPercent(s.inputBp)}` : ''}
                                        </Typography>
                                      </Box>
                                    </Stack>

                                    <Typography
                                      variant="body2"
                                      fontWeight={700}
                                      sx={{ fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}
                                    >
                                      {formatINR(s.sharePaise)}
                                    </Typography>
                                  </Box>
                                );
                              })}
                            </Box>

                            <Stack
                              direction="row"
                              justifyContent="space-between"
                              alignItems="center"
                              flexWrap="wrap"
                              gap={1}
                              sx={{
                                mt: 1.75,
                                pt: 1.5,
                                borderTop: `1px solid ${billoVars.color.border.subtle}`,
                              }}
                            >
                              <Button
                                size="small"
                                variant="text"
                                startIcon={<HistoryRoundedIcon fontSize="small" />}
                                onClick={() =>
                                  setHistoryExpense({ id: item.id, title: item.description })
                                }
                                sx={{
                                  minHeight: 36,
                                  px: 1.5,
                                  color: billoVars.color.text.secondary,
                                  '&:hover': { bgcolor: billoVars.color.action.hover },
                                }}
                              >
                                View history
                              </Button>

                              {canMutate ? (
                                <Stack direction="row" spacing={1} alignItems="center">
                                  <Button
                                    size="small"
                                    variant="contained"
                                    disableElevation
                                    startIcon={<EditRoundedIcon fontSize="small" />}
                                    onClick={() => {
                                      setEditingExpense(item);
                                      setDialogOpen(true);
                                    }}
                                    sx={{
                                      minHeight: 36,
                                      px: 1.75,
                                      bgcolor: billoVars.color.primary.container,
                                      color: billoVars.color.primary.onContainer,
                                      '&:hover': {
                                        bgcolor: billoVars.color.primary.main,
                                        color: billoVars.color.primary.on,
                                      },
                                    }}
                                  >
                                    Edit
                                  </Button>
                                  <Button
                                    size="small"
                                    variant="contained"
                                    disableElevation
                                    startIcon={<DeleteOutlineRoundedIcon fontSize="small" />}
                                    onClick={() => setDeletingExpense(item)}
                                    sx={{
                                      minHeight: 36,
                                      px: 1.75,
                                      bgcolor: billoVars.color.status.error.container,
                                      color: billoVars.color.status.error.onContainer,
                                      '&:hover': {
                                        bgcolor: billoVars.color.status.error.main,
                                        color: billoVars.color.status.error.on,
                                      },
                                    }}
                                  >
                                    Delete
                                  </Button>
                                </Stack>
                              ) : null}
                            </Stack>
                          </Box>
                        </Collapse>
                      </Box>
                    );
                  })}
                </Stack>
              </Paper>
            </Box>
          ))}
        </Stack>
      )}

      {hasAnyArchived ? (
        <Paper
          elevation={0}
          sx={{
            ...billoGlassCardSx,
            p: { xs: 2, sm: 2.5 },
            borderRadius: 3,
          }}
        >
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'stretch', sm: 'center' }}
            spacing={1.5}
          >
            <Button
              variant="text"
              onClick={() => setShowArchived((v) => !v)}
              startIcon={<ArchiveOutlinedIcon />}
              endIcon={showArchived ? <ExpandLessRoundedIcon /> : <ExpandMoreRoundedIcon />}
              sx={{ justifyContent: 'flex-start', color: billoVars.color.text.primary }}
            >
              {data.archivedExpenses.length > 0
                ? `Archived expenses (${data.archivedExpenses.length} · ${formatINR(data.archivedTotalPaise)}${
                    archivedSettlementCount > 0
                      ? ` · ${archivedSettlementCount} ${
                          archivedSettlementCount === 1 ? 'settlement' : 'settlements'
                        }`
                      : ''
                  })`
                : `Archived settlements (${archivedSettlementCount})`}
            </Button>

            {canMutate && showArchived ? (
              <Button
                size="small"
                variant="outlined"
                disabled={restoringId === 'ALL' || bulkBusy}
                startIcon={
                  restoringId === 'ALL' ? (
                    <CircularProgress size={14} color="inherit" />
                  ) : (
                    <RestoreRoundedIcon />
                  )
                }
                onClick={async () => {
                  setRestoringId('ALL');
                  const res = await unarchiveAllExpensesAction({ groupId });
                  setRestoringId(null);
                  if (!res.ok) {
                    refreshExpensesView('error', res.message);
                    return;
                  }
                  setShowArchived(false);
                  const restoredParts: string[] = [];
                  if (res.data.restoredCount > 0) {
                    restoredParts.push(
                      `${res.data.restoredCount} ${
                        res.data.restoredCount === 1 ? 'expense' : 'expenses'
                      }`,
                    );
                  }
                  if (res.data.restoredSettlementCount > 0) {
                    restoredParts.push(
                      `${res.data.restoredSettlementCount} ${
                        res.data.restoredSettlementCount === 1 ? 'settlement' : 'settlements'
                      }`,
                    );
                  }
                  const segments: string[] = [];
                  if (restoredParts.length > 0) {
                    segments.push(`Restored ${restoredParts.join(' and ')}`);
                  }
                  if (res.data.voidedOrphanedSettlementCount > 0) {
                    segments.push(
                      `voided ${res.data.voidedOrphanedSettlementCount} orphaned ${
                        res.data.voidedOrphanedSettlementCount === 1 ? 'settlement' : 'settlements'
                      }`,
                    );
                  }
                  const summary =
                    segments.length > 0 ? segments.join(' and ') : 'Updated archived records';
                  refreshExpensesView('success', `${summary}. Balances and analytics updated.`);
                }}
              >
                Restore all
              </Button>
            ) : null}
          </Stack>

          <Collapse in={showArchived}>
            <Stack spacing={1.25} sx={{ mt: 2 }}>
              {data.archivedExpenses.length === 0 && archivedSettlementCount > 0 ? (
                <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
                  Archived settlements ({archivedSettlementCount}) remain set aside after expenses
                  were restored or removed. Choose Restore all to re-link valid settlements or
                  safely void orphaned ones.
                </Typography>
              ) : null}
              {data.archivedExpenses.map((item) => (
                <Box
                  key={item.id}
                  sx={{
                    ...billoGlassInsetSx,
                    p: 1.75,
                    borderRadius: 2.5,
                    display: 'flex',
                    flexDirection: { xs: 'column', sm: 'row' },
                    alignItems: { xs: 'flex-start', sm: 'center' },
                    justifyContent: 'space-between',
                    gap: 1.5,
                  }}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                      <Typography variant="body2" fontWeight={700}>
                        {item.description}
                      </Typography>
                      <Chip
                        size="small"
                        label={EXPENSE_CATEGORY_LABELS[item.category]}
                        sx={{ height: 20, fontSize: '0.6875rem' }}
                      />
                    </Stack>
                    <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                      {item.payerUserId === currentUserId ? 'You paid' : `${item.payerName} paid`} ·{' '}
                      {formatDateLabel(item.expenseDate)} · {formatINR(item.amountPaise)}
                    </Typography>
                  </Box>

                  {canMutate ? (
                    <Button
                      size="small"
                      variant="outlined"
                      disabled={restoringId !== null || bulkBusy}
                      startIcon={
                        restoringId === item.id ? (
                          <CircularProgress size={14} color="inherit" />
                        ) : (
                          <RestoreRoundedIcon fontSize="small" />
                        )
                      }
                      onClick={() => setRestoringCandidate(item)}
                    >
                      Restore
                    </Button>
                  ) : null}
                </Box>
              ))}
            </Stack>
          </Collapse>
        </Paper>
      ) : null}

      <Dialog
        open={restoringCandidate !== null}
        onClose={() => !restoringId && setRestoringCandidate(null)}
        fullWidth
        maxWidth="xs"
      >
        {(() => {
          if (!restoringCandidate) return null;
          const netMap = computeNetBalances([
            {
              payerUserId: restoringCandidate.payerUserId,
              amountPaise: restoringCandidate.amountPaise,
              splits: restoringCandidate.splits.map((s) => ({
                userId: s.userId,
                sharePaise: s.sharePaise,
              })),
            },
          ]);
          const previewDelta = formatNetDeltaSummary(
            Object.fromEntries(netMap.entries()),
            memberNameMap,
            currentUserId,
          );
          return (
            <>
              <DialogTitle>Restore &ldquo;{restoringCandidate.description}&rdquo;?</DialogTitle>
              <DialogContent dividers>
                <Stack spacing={1.5}>
                  <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
                    Restoring this {formatINR(restoringCandidate.amountPaise)} expense returns it to
                    active balances, dashboard totals, and analytics.
                  </Typography>
                  <Alert severity="info">
                    Balance change: {previewDelta}
                    {archivedSettlementCount > 0
                      ? ' Archived settlements stay set aside until you click Restore all.'
                      : ''}
                  </Alert>
                </Stack>
              </DialogContent>
              <DialogActions sx={{ px: 3, py: 2 }}>
                <Button onClick={() => setRestoringCandidate(null)} disabled={Boolean(restoringId)}>
                  Cancel
                </Button>
                <Button
                  variant="contained"
                  disabled={Boolean(restoringId)}
                  startIcon={
                    restoringId === restoringCandidate.id ? (
                      <CircularProgress size={16} color="inherit" />
                    ) : undefined
                  }
                  onClick={async () => {
                    const target = restoringCandidate;
                    setRestoringId(target.id);
                    const res = await unarchiveExpenseAction({
                      groupId,
                      expenseId: target.id,
                    });
                    setRestoringId(null);
                    setRestoringCandidate(null);
                    if (!res.ok) {
                      refreshExpensesView('error', res.message);
                      return;
                    }
                    refreshExpensesView(
                      'success',
                      `Restored "${target.description}". Balances updated.`,
                    );
                  }}
                >
                  {restoringId === restoringCandidate.id ? 'Restoring…' : 'Restore expense'}
                </Button>
              </DialogActions>
            </>
          );
        })()}
      </Dialog>

      <Dialog
        open={confirmBulk !== null}
        onClose={() => !bulkBusy && setConfirmBulk(null)}
        fullWidth
        maxWidth="xs"
      >
        {(() => {
          const expectedCounts = clearExpected ?? {
            activeExpenses: groupActiveCount,
            liveSettlements: liveSettlementCount,
          };
          const isResetOnly =
            confirmBulk === 'CLEAR' &&
            expectedCounts.activeExpenses === 0 &&
            expectedCounts.liveSettlements > 0;
          const clearNameMatches = clearConfirmName.trim() === groupName.trim();

          return (
            <>
              <DialogTitle>
                {confirmBulk === 'ARCHIVE'
                  ? 'Archive all active expenses?'
                  : isResetOnly
                    ? 'Reset lingering group settlements?'
                    : 'Clear all active expenses?'}
              </DialogTitle>
              <DialogContent dividers>
                <Stack spacing={1.5}>
                  {bulkError ? (
                    <Alert
                      severity="error"
                      icon={<ErrorOutlineRoundedIcon fontSize="inherit" />}
                      role="alert"
                    >
                      {bulkError}
                    </Alert>
                  ) : null}
                  {confirmBulk === 'CLEAR' ? (
                    <Alert severity="warning">
                      This cannot be undone. Cleared expenses and voided settlements cannot be
                      restored in Billo.
                    </Alert>
                  ) : null}
                  <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
                    {confirmBulk === 'ARCHIVE'
                      ? `This will move all ${groupActiveCount} active ${
                          groupActiveCount === 1 ? 'expense' : 'expenses'
                        } (${formatINR(groupActiveTotalPaise)})${
                          liveSettlementCount > 0
                            ? ` and ${liveSettlementCount} live ${
                                liveSettlementCount === 1 ? 'settlement' : 'settlements'
                              }`
                            : ''
                        } in "${groupName}" into Archived so they stop counting toward active balances, dashboard totals, and analytics until restored.`
                      : isResetOnly
                        ? `Active expenses in "${groupName}" are already cleared. Clearing will void ${expectedCounts.liveSettlements} live ${
                            expectedCounts.liveSettlements === 1 ? 'settlement' : 'settlements'
                          } so balances, dashboard totals, and analytics return to ₹0.00.`
                        : `This will permanently clear all ${expectedCounts.activeExpenses} active ${
                            expectedCounts.activeExpenses === 1 ? 'expense' : 'expenses'
                          } (${formatINR(groupActiveTotalPaise)})${
                            expectedCounts.liveSettlements > 0
                              ? ` and void ${expectedCounts.liveSettlements} live ${
                                  expectedCounts.liveSettlements === 1
                                    ? 'settlement'
                                    : 'settlements'
                                }`
                              : ''
                          } across "${groupName}".`}
                  </Typography>
                  {confirmBulk === 'ARCHIVE' && openBalancePaise > 0 ? (
                    <Alert severity="info">
                      Setting aside {formatINR(openBalancePaise)} in open balances until restored.
                    </Alert>
                  ) : null}
                  {confirmBulk === 'CLEAR' ? (
                    <TextField
                      fullWidth
                      size="small"
                      label={`Type "${groupName}" to confirm`}
                      placeholder={groupName}
                      value={clearConfirmName}
                      onChange={(e) => setClearConfirmName(e.target.value)}
                      disabled={bulkBusy}
                      autoComplete="off"
                    />
                  ) : null}
                </Stack>
              </DialogContent>
              <DialogActions sx={{ px: 3, py: 2 }}>
                <Button onClick={() => setConfirmBulk(null)} disabled={bulkBusy}>
                  Cancel
                </Button>
                <Button
                  variant="contained"
                  color={confirmBulk === 'CLEAR' ? 'error' : 'primary'}
                  disabled={bulkBusy || (confirmBulk === 'CLEAR' && !clearNameMatches)}
                  startIcon={bulkBusy ? <CircularProgress size={16} color="inherit" /> : undefined}
                  onClick={async () => {
                    setBulkError(null);
                    setBulkBusy(true);
                    try {
                      if (confirmBulk === 'ARCHIVE') {
                        const res = await archiveAllExpensesAction({ groupId });
                        if (!res.ok) {
                          setBulkError(res.message);
                          return;
                        }
                        setConfirmBulk(null);
                        const parts = [
                          `${res.data.archivedCount} active ${
                            res.data.archivedCount === 1 ? 'expense' : 'expenses'
                          }`,
                        ];
                        if (res.data.archivedSettlementCount > 0) {
                          parts.push(
                            `${res.data.archivedSettlementCount} ${
                              res.data.archivedSettlementCount === 1 ? 'settlement' : 'settlements'
                            }`,
                          );
                        }
                        refreshExpensesView(
                          'success',
                          `Archived ${parts.join(' and ')}. Active balances reset until restored.`,
                        );
                      } else {
                        const res = await clearAllExpensesAction({
                          groupId,
                          expected: expectedCounts,
                        });
                        if (!res.ok) {
                          setBulkError(res.message);
                          if (res.code === 'STALE_VERSION') {
                            router.refresh();
                          }
                          return;
                        }
                        setConfirmBulk(null);
                        const parts: string[] = [];
                        if (res.data.clearedCount > 0) {
                          parts.push(
                            `cleared ${res.data.clearedCount} active ${
                              res.data.clearedCount === 1 ? 'expense' : 'expenses'
                            }`,
                          );
                        }
                        if (res.data.voidedSettlementCount > 0) {
                          parts.push(
                            `reset ${res.data.voidedSettlementCount} ${
                              res.data.voidedSettlementCount === 1 ? 'settlement' : 'settlements'
                            }`,
                          );
                        }
                        refreshExpensesView(
                          'success',
                          `${parts.length > 0 ? parts.join(' and ').replace(/^[a-z]/, (c) => c.toUpperCase()) : 'Cleared group'}. Balances, dashboard, and analytics updated.`,
                        );
                      }
                    } finally {
                      setBulkBusy(false);
                    }
                  }}
                >
                  {bulkBusy
                    ? confirmBulk === 'ARCHIVE'
                      ? 'Archiving…'
                      : 'Clearing…'
                    : confirmBulk === 'ARCHIVE'
                      ? 'Archive all'
                      : isResetOnly
                        ? 'Reset settlements'
                        : 'Clear all'}
                </Button>
              </DialogActions>
            </>
          );
        })()}
      </Dialog>

      <AddExpenseDialog
        open={dialogOpen}
        onClose={() => {
          setDialogOpen(false);
          setEditingExpense(null);
        }}
        onSaved={(message) => refreshExpensesView('success', message)}
        onStaleReload={(message) => refreshExpensesView('error', message)}
        groupId={groupId}
        currentUserId={currentUserId}
        activeMembers={activeMembers}
        allMembers={allMembers}
        todayIst={todayIst}
        initialExpense={editingExpense}
        hasGroupSettlements={hasGroupSettlements}
      />

      <DeleteExpenseDialog
        expense={deletingExpense}
        currentUserId={currentUserId}
        memberNames={memberNameMap}
        hasGroupSettlements={hasGroupSettlements}
        onClose={() => setDeletingExpense(null)}
        onDeleted={(message) => refreshExpensesView('success', message)}
        onStaleReload={(message) => refreshExpensesView('error', message)}
      />

      <ExpenseHistoryDialog
        groupId={groupId}
        expenseId={historyExpense?.id ?? null}
        expenseTitle={historyExpense?.title ?? ''}
        currentUserId={currentUserId}
        onClose={() => setHistoryExpense(null)}
      />
    </Stack>
  );
}
