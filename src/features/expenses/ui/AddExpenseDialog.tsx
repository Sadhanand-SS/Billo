'use client';

import * as React from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { computeExpenseEffectDelta } from '@/domain/expense-edit/expense-edit-rules';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  type ExpenseCategoryValue,
} from '@/domain/expenses/categories';
import { formatINR, parseExpenseAmountInput, parseRupeeInput } from '@/domain/money/paise';
import {
  type SplitMethodValue,
  computeEqualSplit,
  computeExactSplit,
  computePercentageSplit,
  parsePercentageInputToBp,
} from '@/domain/splits/split-engine';
import {
  type SerializedExpenseItem,
  createExpenseAction,
  updateExpenseAction,
} from '@/features/expenses/actions';
import { formatNetDeltaSummary } from '@/features/money/format-net-delta';
import {
  paiseToDecimalInput,
  sanitizeDecimalInput,
} from '@/features/money/sanitize-decimal-input';
import { billoVars } from '@/theme/mui/theme';

export type ActiveMemberOption = {
  userId: string;
  name: string;
};

function bpToPercentInput(bp: number): string {
  const whole = Math.floor(bp / 100);
  const rem = bp % 100;
  if (rem === 0) return String(whole);
  return `${whole}.${String(rem).padStart(2, '0').replace(/0$/, '')}`;
}

export function AddExpenseDialog({
  open,
  onClose,
  onSaved,
  onStaleReload,
  groupId,
  currentUserId,
  activeMembers,
  allMembers,
  todayIst,
  initialExpense = null,
  hasGroupSettlements = false,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (message?: string) => void;
  onStaleReload?: (message: string) => void;
  groupId: string;
  currentUserId: string;
  activeMembers: ActiveMemberOption[];
  allMembers?: ActiveMemberOption[];
  todayIst: string;
  initialExpense?: SerializedExpenseItem | null;
  hasGroupSettlements?: boolean;
}) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const isEdit = Boolean(initialExpense);

  const activeSet = React.useMemo(
    () => new Set(activeMembers.map((m) => m.userId)),
    [activeMembers],
  );

  const displayMembers = React.useMemo(() => {
    const map = new Map<string, ActiveMemberOption & { isFormer: boolean }>();
    for (const m of activeMembers) {
      map.set(m.userId, { ...m, isFormer: false });
    }
    if (initialExpense) {
      const lookup = new Map((allMembers ?? []).map((m) => [m.userId, m.name]));
      if (!map.has(initialExpense.payerUserId)) {
        map.set(initialExpense.payerUserId, {
          userId: initialExpense.payerUserId,
          name: lookup.get(initialExpense.payerUserId) ?? initialExpense.payerName,
          isFormer: true,
        });
      }
      for (const s of initialExpense.splits) {
        if (!map.has(s.userId)) {
          map.set(s.userId, {
            userId: s.userId,
            name: lookup.get(s.userId) ?? s.userName,
            isFormer: true,
          });
        }
      }
    }
    return [...map.values()];
  }, [activeMembers, allMembers, initialExpense]);

  const memberNameMap = React.useMemo(
    () => new Map(displayMembers.map((m) => [m.userId, m.name])),
    [displayMembers],
  );

  const [amountText, setAmountText] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [payerUserId, setPayerUserId] = React.useState(currentUserId);
  const [expenseDate, setExpenseDate] = React.useState(todayIst);
  const [category, setCategory] = React.useState<ExpenseCategoryValue>('FOOD_AND_DRINKS');
  const [selectedIds, setSelectedIds] = React.useState<string[]>(() =>
    activeMembers.map((m) => m.userId),
  );
  const [splitMethod, setSplitMethod] = React.useState<SplitMethodValue>('EQUAL');
  const [exactTexts, setExactTexts] = React.useState<Record<string, string>>({});
  const [percentTexts, setPercentTexts] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [submitting, setSubmitting] = React.useState(false);
  const wasOpen = React.useRef(false);

  React.useEffect(() => {
    if (!open) {
      wasOpen.current = false;
      return;
    }
    if (wasOpen.current) return;
    wasOpen.current = true;

    setFormError(null);
    setFieldErrors({});

    if (initialExpense) {
      setAmountText(paiseToDecimalInput(initialExpense.amountPaise));
      setDescription(initialExpense.description);
      setPayerUserId(initialExpense.payerUserId);
      setExpenseDate(initialExpense.expenseDate);
      setCategory(initialExpense.category);
      setSelectedIds(initialExpense.splits.map((s) => s.userId));
      setSplitMethod(initialExpense.splitMethod);

      const nextExact: Record<string, string> = {};
      const nextPercent: Record<string, string> = {};
      for (const s of initialExpense.splits) {
        nextExact[s.userId] = paiseToDecimalInput(s.inputPaise ?? s.sharePaise);
        if (s.inputBp !== null) {
          nextPercent[s.userId] = bpToPercentInput(s.inputBp);
        }
      }
      setExactTexts(nextExact);
      setPercentTexts(nextPercent);
      return;
    }

    setAmountText('');
    setDescription('');
    setPayerUserId(
      activeMembers.some((m) => m.userId === currentUserId)
        ? currentUserId
        : (activeMembers[0]?.userId ?? ''),
    );
    setExpenseDate(todayIst);
    setCategory('FOOD_AND_DRINKS');
    setSelectedIds(activeMembers.map((m) => m.userId));
    setSplitMethod('EQUAL');
    setExactTexts({});
    setPercentTexts({});
  }, [open, initialExpense, activeMembers, currentUserId, todayIst]);

  const parsedAmount = parseExpenseAmountInput(amountText);
  const amountPaise = parsedAmount.ok ? parsedAmount.value : null;

  // Compute live preview using pure domain functions
  const liveSplit = React.useMemo(() => {
    if (amountPaise === null) {
      return { ok: false as const, message: 'Enter an amount to see each share.' };
    }
    if (selectedIds.length === 0) {
      return { ok: false as const, message: 'Select at least one participant.' };
    }

    if (splitMethod === 'EQUAL') {
      return computeEqualSplit(amountPaise, selectedIds);
    }

    if (splitMethod === 'EXACT') {
      const entries: Array<{ userId: string; amountPaise: number }> = [];
      for (const uid of selectedIds) {
        const txt = exactTexts[uid] ?? '';
        const p = parseRupeeInput(txt);
        if (!p.ok) {
          return { ok: false as const, message: 'Enter a valid ₹ amount for each participant.' };
        }
        entries.push({ userId: uid, amountPaise: p.value });
      }
      return computeExactSplit(amountPaise, entries);
    }

    const entries: Array<{ userId: string; basisPoints: number }> = [];
    for (const uid of selectedIds) {
      const txt = percentTexts[uid] ?? '';
      const bp = parsePercentageInputToBp(txt);
      if (!bp.ok) {
        return { ok: false as const, message: 'Enter a valid percentage for each participant.' };
      }
      entries.push({ userId: uid, basisPoints: bp.basisPoints });
    }
    return computePercentageSplit(amountPaise, entries);
  }, [amountPaise, selectedIds, splitMethod, exactTexts, percentTexts]);

  const shareMap = React.useMemo(() => {
    const map = new Map<string, number>();
    if (liveSplit.ok) {
      for (const s of liveSplit.splits) {
        map.set(s.userId, s.sharePaise);
      }
    }
    return map;
  }, [liveSplit]);

  function toggleParticipant(userId: string) {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  }

  const editEffectPreview = React.useMemo(() => {
    if (!initialExpense || amountPaise === null || !liveSplit.ok || !payerUserId) {
      return null;
    }
    return computeExpenseEffectDelta({
      oldExpense: {
        payerUserId: initialExpense.payerUserId,
        amountPaise: initialExpense.amountPaise,
        splits: initialExpense.splits.map((s) => ({
          userId: s.userId,
          sharePaise: s.sharePaise,
        })),
      },
      newExpense: {
        payerUserId,
        amountPaise,
        splits: liveSplit.splits.map((s) => ({
          userId: s.userId,
          sharePaise: s.sharePaise,
        })),
      },
    });
  }, [initialExpense, amountPaise, liveSplit, payerUserId]);

  const canSave =
    !submitting &&
    parsedAmount.ok &&
    description.trim().length >= 1 &&
    description.trim().length <= 140 &&
    Boolean(payerUserId) &&
    expenseDate.length === 10 &&
    liveSplit.ok;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});
    if (!canSave) return;

    const splitPayload =
      splitMethod === 'EQUAL'
        ? { method: 'EQUAL' as const, participantUserIds: selectedIds }
        : splitMethod === 'EXACT'
          ? {
              method: 'EXACT' as const,
              entries: selectedIds.map((userId) => ({
                userId,
                amountText: exactTexts[userId] ?? '',
              })),
            }
          : {
              method: 'PERCENTAGE' as const,
              entries: selectedIds.map((userId) => ({
                userId,
                percentText: percentTexts[userId] ?? '',
              })),
            };

    setSubmitting(true);
    try {
      if (initialExpense) {
        const res = await updateExpenseAction({
          groupId,
          expenseId: initialExpense.id,
          expectedVersion: initialExpense.version,
          description,
          amountText,
          payerUserId,
          expenseDate,
          category,
          split: splitPayload,
        });
        if (!res.ok) {
          if (res.code === 'STALE_VERSION' && onStaleReload) {
            onStaleReload(res.message);
            onClose();
            return;
          }
          setFormError(res.message);
          if (res.fieldErrors) setFieldErrors(res.fieldErrors);
          return;
        }
        const summary = formatNetDeltaSummary(res.data.netDelta, memberNameMap, currentUserId);
        onSaved(
          summary === 'No balance changes'
            ? 'Expense updated.'
            : `Expense updated (${summary}).`,
        );
        onClose();
        return;
      }

      const res = await createExpenseAction({
        groupId,
        description,
        amountText,
        payerUserId,
        expenseDate,
        category,
        split: splitPayload,
      });
      if (!res.ok) {
        setFormError(res.message);
        if (res.fieldErrors) setFieldErrors(res.fieldErrors);
        return;
      }
      onSaved();
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => !submitting && onClose()}
      fullScreen={fullScreen}
      fullWidth
      maxWidth="sm"
    >
      <Box
        component="form"
        onSubmit={handleSubmit}
        noValidate
        sx={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
        }}
      >
        <DialogTitle>{isEdit ? 'Edit expense' : 'Add expense'}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2.5} sx={{ pt: 0.5 }}>
            {formError ? (
              <Alert
                severity="error"
                icon={<ErrorOutlineRoundedIcon fontSize="inherit" />}
                role="alert"
              >
                {formError}
              </Alert>
            ) : null}

            <TextField
              id="expense-amount"
              name="amountText"
              label="Amount"
              required
              fullWidth
              autoFocus
              value={amountText}
              onChange={(e) => setAmountText(sanitizeDecimalInput(e.target.value, 7))}
              error={Boolean(fieldErrors.amount) || (amountText.length > 0 && !parsedAmount.ok)}
              helperText={
                fieldErrors.amount ||
                (amountText.length > 0 && !parsedAmount.ok
                  ? parsedAmount.message
                  : parsedAmount.ok
                    ? `Total: ${formatINR(parsedAmount.value)}`
                    : 'Up to ₹10,00,000.00 (e.g. 1250.50)')
              }
              slotProps={{
                htmlInput: { inputMode: 'decimal' },
                input: {
                  startAdornment: <InputAdornment position="start">₹</InputAdornment>,
                  sx: {
                    fontSize: '1.25rem',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                  },
                },
              }}
            />

            <TextField
              id="expense-description"
              name="description"
              label="Description"
              required
              fullWidth
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              error={Boolean(fieldErrors.description)}
              helperText={fieldErrors.description || `${description.trim().length}/140 characters`}
              slotProps={{ input: { sx: { fontSize: '1rem' } } }}
            />

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                select
                id="expense-payer"
                label="Paid by"
                value={payerUserId}
                onChange={(e) => setPayerUserId(e.target.value)}
                fullWidth
                error={Boolean(fieldErrors.payerUserId)}
                helperText={fieldErrors.payerUserId}
                slotProps={{ input: { sx: { fontSize: '1rem' } } }}
              >
                {displayMembers.map((m) => (
                  <MenuItem
                    key={m.userId}
                    value={m.userId}
                    disabled={m.isFormer && m.userId !== initialExpense?.payerUserId}
                  >
                    {m.name}
                    {m.userId === currentUserId ? ' (you)' : ''}
                    {m.isFormer ? ' (left)' : ''}
                  </MenuItem>
                ))}
              </TextField>

              <TextField
                id="expense-date"
                type="date"
                label="Date (IST)"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                fullWidth
                error={Boolean(fieldErrors.expenseDate)}
                helperText={fieldErrors.expenseDate}
                slotProps={{
                  htmlInput: { max: todayIst },
                  inputLabel: { shrink: true },
                  input: { sx: { fontSize: '1rem' } },
                }}
              />
            </Stack>

            <Box>
              <Typography variant="subtitle2" sx={{ mb: 1, color: billoVars.color.text.secondary }}>
                Category
              </Typography>
              <Stack direction="row" flexWrap="wrap" gap={1}>
                {EXPENSE_CATEGORIES.map((cat) => {
                  const selected = category === cat;
                  return (
                    <Chip
                      key={cat}
                      label={EXPENSE_CATEGORY_LABELS[cat]}
                      onClick={() => setCategory(cat)}
                      variant={selected ? 'filled' : 'outlined'}
                      sx={{
                        minHeight: 36,
                        bgcolor: selected ? billoVars.color.action.selected : 'transparent',
                        color: selected
                          ? billoVars.color.secondary.onContainer
                          : billoVars.color.text.primary,
                        borderColor: selected
                          ? billoVars.color.secondary.main
                          : billoVars.color.border.default,
                        fontWeight: selected ? 600 : 400,
                      }}
                    />
                  );
                })}
              </Stack>
            </Box>

            <Box>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography variant="subtitle2" sx={{ color: billoVars.color.text.secondary }}>
                  Split between ({selectedIds.length} selected)
                </Typography>
                <Button
                  size="small"
                  onClick={() => setSelectedIds(activeMembers.map((m) => m.userId))}
                  sx={{ minHeight: 36 }}
                >
                  Select all
                </Button>
              </Stack>

              <ToggleButtonGroup
                exclusive
                value={splitMethod}
                onChange={(_e, next: SplitMethodValue | null) => {
                  if (next) setSplitMethod(next);
                }}
                aria-label="Split method"
                fullWidth
                size="small"
                sx={{
                  mb: 2,
                  '& .MuiToggleButton-root': {
                    minHeight: 44,
                    textTransform: 'none',
                    fontWeight: 600,
                  },
                }}
              >
                <ToggleButton value="EQUAL">Equal</ToggleButton>
                <ToggleButton value="EXACT">Exact (₹)</ToggleButton>
                <ToggleButton value="PERCENTAGE">Percent (%)</ToggleButton>
              </ToggleButtonGroup>

              <Stack spacing={1.25}>
                {displayMembers.map((m) => {
                  const checked = selectedIds.includes(m.userId);
                  const computedShare = shareMap.get(m.userId);
                  const isFormer = !activeSet.has(m.userId);
                  return (
                    <Stack
                      key={m.userId}
                      direction="row"
                      alignItems="center"
                      justifyContent="space-between"
                      spacing={1.5}
                      sx={{
                        px: 1.5,
                        py: 0.75,
                        borderRadius: 2,
                        bgcolor: checked
                          ? billoVars.color.surface.sunken
                          : 'transparent',
                        border: `1px solid ${billoVars.color.border.subtle}`,
                      }}
                    >
                      <FormControlLabel
                        control={
                          <Checkbox
                            checked={checked}
                            disabled={isFormer}
                            onChange={() => toggleParticipant(m.userId)}
                          />
                        }
                        label={`${m.name}${m.userId === currentUserId ? ' (you)' : ''}${isFormer ? ' (left)' : ''}`}
                        sx={{ flex: 1, minHeight: 44, m: 0 }}
                      />

                      {checked && splitMethod === 'EQUAL' ? (
                        <Typography
                          variant="body2"
                          fontWeight={600}
                          sx={{ fontVariantNumeric: 'tabular-nums' }}
                        >
                          {computedShare !== undefined ? formatINR(computedShare) : '—'}
                        </Typography>
                      ) : null}

                      {checked && splitMethod === 'EXACT' ? (
                        <TextField
                          size="small"
                          aria-label={`Exact share in rupees for ${m.name}`}
                          value={exactTexts[m.userId] ?? ''}
                          onChange={(e) => {
                            const next = sanitizeDecimalInput(e.target.value, 7);
                            setExactTexts((prev) => ({ ...prev, [m.userId]: next }));
                          }}
                          sx={{ width: 130 }}
                          slotProps={{
                            htmlInput: { inputMode: 'decimal' },
                            input: {
                              startAdornment: <InputAdornment position="start">₹</InputAdornment>,
                              sx: { fontSize: '1rem', fontVariantNumeric: 'tabular-nums' },
                            },
                          }}
                        />
                      ) : null}

                      {checked && splitMethod === 'PERCENTAGE' ? (
                        <Stack direction="row" spacing={1} alignItems="center">
                          <TextField
                            size="small"
                            aria-label={`Percentage for ${m.name}`}
                            value={percentTexts[m.userId] ?? ''}
                            onChange={(e) => {
                              const next = sanitizeDecimalInput(e.target.value, 3);
                              setPercentTexts((prev) => ({ ...prev, [m.userId]: next }));
                            }}
                            sx={{ width: 110 }}
                            slotProps={{
                              htmlInput: { inputMode: 'decimal' },
                              input: {
                                endAdornment: <InputAdornment position="end">%</InputAdornment>,
                                sx: { fontSize: '1rem', fontVariantNumeric: 'tabular-nums' },
                              },
                            }}
                          />
                          <Typography
                            variant="caption"
                            sx={{
                              minWidth: 72,
                              textAlign: 'right',
                              fontVariantNumeric: 'tabular-nums',
                              color: billoVars.color.text.secondary,
                            }}
                          >
                            {computedShare !== undefined ? formatINR(computedShare) : '—'}
                          </Typography>
                        </Stack>
                      ) : null}
                    </Stack>
                  );
                })}
              </Stack>

              <Box aria-live="polite" sx={{ mt: 1.5 }}>
                {liveSplit.ok ? (
                  <Alert
                    severity="success"
                    icon={<CheckCircleRoundedIcon fontSize="inherit" />}
                  >
                    Split adds up to {formatINR(amountPaise!)} cleanly.
                  </Alert>
                ) : (
                  <Alert
                    severity={amountPaise !== null ? 'warning' : 'info'}
                    icon={<ErrorOutlineRoundedIcon fontSize="inherit" />}
                  >
                    {liveSplit.message}
                  </Alert>
                )}
              </Box>

              {isEdit && editEffectPreview ? (
                <Alert
                  severity="info"
                  icon={<InfoOutlinedIcon fontSize="inherit" />}
                  sx={{ mt: 1.5 }}
                >
                  <Typography variant="body2" fontWeight={600}>
                    Preview:{' '}
                    {Object.keys(editEffectPreview).length === 0
                      ? 'No balance changes — only expense details will change.'
                      : `This edit changes balances: ${formatNetDeltaSummary(editEffectPreview, memberNameMap, currentUserId)}`}
                  </Typography>
                  {hasGroupSettlements && Object.keys(editEffectPreview).length > 0 ? (
                    <Typography variant="caption" sx={{ display: 'block', mt: 0.25 }}>
                      Settlements stay as recorded. Balances have been recalculated.
                    </Typography>
                  ) : null}
                </Alert>
              ) : null}
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={onClose} disabled={submitting} sx={{ minHeight: 44 }}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={!canSave}
            startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : undefined}
            sx={{
              minHeight: 44,
              bgcolor: billoVars.color.primary.main,
              color: billoVars.color.primary.on,
            }}
          >
            {submitting ? 'Saving…' : isEdit ? 'Save changes' : 'Save expense'}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
