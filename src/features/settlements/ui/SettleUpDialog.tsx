'use client';

import * as React from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import InputAdornment from '@mui/material/InputAdornment';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import type { GroupLedgerMemberRow } from '@/application/ports/ledger';
import { formatINR, parseExpenseAmountInput } from '@/domain/money/paise';
import { maxSettlementAllowedPaise } from '@/domain/settlement/settlement-rules';
import {
  paiseToDecimalInput,
  sanitizeDecimalInput,
} from '@/features/money/sanitize-decimal-input';
import { createSettlementAction } from '@/features/settlements/actions';
import { billoVars } from '@/theme/mui/theme';

export type SettleUpPreset = {
  fromUserId: string;
  toUserId: string;
  amountPaise: number;
};

export function SettleUpDialog({
  open,
  onClose,
  onSaved,
  groupId,
  currentUserId,
  members,
  todayIst,
  preset,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
  groupId: string;
  currentUserId: string;
  members: GroupLedgerMemberRow[];
  todayIst: string;
  preset: SettleUpPreset | null;
}) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));

  const activeOthers = React.useMemo(
    () => members.filter((m) => m.status === 'ACTIVE' && m.userId !== currentUserId),
    [members, currentUserId],
  );

  const memberById = React.useMemo(
    () => new Map(members.map((m) => [m.userId, m])),
    [members],
  );

  const [direction, setDirection] = React.useState<'PAY' | 'RECEIVE'>('PAY');
  const [otherUserId, setOtherUserId] = React.useState('');
  const [amountText, setAmountText] = React.useState('');
  const [settledOn, setSettledOn] = React.useState(todayIst);
  const [note, setNote] = React.useState('');
  const [idempotencyKey, setIdempotencyKey] = React.useState('');

  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const wasOpen = React.useRef(false);

  React.useEffect(() => {
    if (!open) {
      wasOpen.current = false;
      return;
    }
    if (wasOpen.current) return;
    wasOpen.current = true;

    setIdempotencyKey(crypto.randomUUID());
    setErrorMsg(null);
    setDuplicateWarning(null);
    setFieldErrors({});
    setSettledOn(todayIst);
    setNote('');

    if (preset) {
      if (preset.fromUserId === currentUserId) {
        setDirection('PAY');
        setOtherUserId(preset.toUserId);
      } else {
        setDirection('RECEIVE');
        setOtherUserId(preset.fromUserId);
      }
      setAmountText(paiseToDecimalInput(preset.amountPaise));
      return;
    }

    const me = memberById.get(currentUserId);
    const defaultDir = (me?.netPaise ?? 0) > 0 ? 'RECEIVE' : 'PAY';
    setDirection(defaultDir);

    const bestOther =
      activeOthers.find((m) => (defaultDir === 'PAY' ? m.netPaise > 0 : m.netPaise < 0)) ??
      activeOthers[0];
    setOtherUserId(bestOther?.userId ?? '');

    if (me && bestOther) {
      const cap =
        defaultDir === 'PAY'
          ? maxSettlementAllowedPaise(me.netPaise, bestOther.netPaise)
          : maxSettlementAllowedPaise(bestOther.netPaise, me.netPaise);
      setAmountText(cap > 0 ? paiseToDecimalInput(cap) : '');
    } else {
      setAmountText('');
    }
  }, [open, preset, currentUserId, activeOthers, memberById, todayIst]);

  const fromUserId = direction === 'PAY' ? currentUserId : otherUserId;
  const toUserId = direction === 'PAY' ? otherUserId : currentUserId;
  const fromMember = memberById.get(fromUserId);
  const toMember = memberById.get(toUserId);

  const allowedCapPaise =
    fromMember && toMember
      ? maxSettlementAllowedPaise(fromMember.netPaise, toMember.netPaise)
      : 0;

  const parsedAmount = parseExpenseAmountInput(amountText);

  async function submitSettlement(confirmDuplicate: boolean) {
    setErrorMsg(null);
    setFieldErrors({});

    if (!otherUserId) {
      setErrorMsg('Select another active member to settle with.');
      return;
    }
    if (!parsedAmount.ok) {
      setFieldErrors({ amount: parsedAmount.message });
      return;
    }

    setSubmitting(true);
    try {
      const res = await createSettlementAction({
        groupId,
        fromUserId,
        toUserId,
        amountText,
        settledOn,
        note,
        idempotencyKey,
        confirmDuplicate,
      });

      if (!res.ok) {
        if (res.code === 'POSSIBLE_DUPLICATE') {
          setDuplicateWarning(res.message);
          return;
        }
        setDuplicateWarning(null);
        setErrorMsg(res.message);
        if (res.fieldErrors) setFieldErrors(res.fieldErrors);
        return;
      }

      setDuplicateWarning(null);
      onSaved(
        res.data.replayed
          ? 'Settlement was already recorded.'
          : `Settlement of ${formatINR(parsedAmount.value)} recorded.`,
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onClose={submitting ? undefined : onClose} fullWidth maxWidth="sm" fullScreen={fullScreen}>
      <DialogTitle>Record settlement</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5} sx={{ pt: 0.5 }}>
          {errorMsg ? (
            <Alert severity="error" icon={<ErrorOutlineRoundedIcon fontSize="inherit" />} role="alert">
              {errorMsg}
            </Alert>
          ) : null}

          {duplicateWarning ? (
            <Alert
              severity="warning"
              icon={<WarningAmberRoundedIcon fontSize="inherit" />}
              role="alert"
            >
              <Stack spacing={1}>
                <Typography variant="body2">{duplicateWarning}</Typography>
                <Box>
                  <Button
                    size="small"
                    variant="contained"
                    color="warning"
                    disabled={submitting}
                    onClick={() => void submitSettlement(true)}
                  >
                    Confirm &amp; record anyway
                  </Button>
                </Box>
              </Stack>
            </Alert>
          ) : null}

          <Box>
            <Typography variant="caption" sx={{ color: billoVars.color.text.secondary, display: 'block', mb: 0.75 }}>
              Direction
            </Typography>
            <ToggleButtonGroup
              exclusive
              fullWidth
              value={direction}
              onChange={(_, val: 'PAY' | 'RECEIVE' | null) => {
                if (!val) return;
                setDirection(val);
                setDuplicateWarning(null);
              }}
              size="small"
            >
              <ToggleButton value="PAY" sx={{ minHeight: 44, textTransform: 'none', fontWeight: 600 }}>
                I paid someone
              </ToggleButton>
              <ToggleButton value="RECEIVE" sx={{ minHeight: 44, textTransform: 'none', fontWeight: 600 }}>
                Someone paid me
              </ToggleButton>
            </ToggleButtonGroup>
          </Box>

          <TextField
            select
            label={direction === 'PAY' ? 'Paid to' : 'Received from'}
            value={otherUserId}
            onChange={(e) => {
              setOtherUserId(e.target.value);
              setDuplicateWarning(null);
            }}
            fullWidth
            required
          >
            {activeOthers.map((m) => (
              <MenuItem key={m.userId} value={m.userId}>
                {m.name} (
                {m.netPaise > 0
                  ? `owed ${formatINR(m.netPaise)}`
                  : m.netPaise < 0
                    ? `owes ${formatINR(-m.netPaise)}`
                    : 'settled'}
                )
              </MenuItem>
            ))}
          </TextField>

          {fromMember && toMember ? (
            <Box
              sx={{
                p: 1.5,
                borderRadius: 2,
                bgcolor: billoVars.color.surface.sunken,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 1.5,
                flexWrap: 'wrap',
              }}
            >
              <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
                {allowedCapPaise > 0
                  ? `${fromMember.name} can pay ${toMember.name} up to ${formatINR(allowedCapPaise)}.`
                  : `${fromMember.name} and ${toMember.name} cannot settle in this direction right now.`}
              </Typography>
              {allowedCapPaise > 0 ? (
                <Chip
                  size="small"
                  label={`Fill max (${formatINR(allowedCapPaise)})`}
                  onClick={() => setAmountText(paiseToDecimalInput(allowedCapPaise))}
                  sx={{
                    bgcolor: billoVars.color.primary.container,
                    color: billoVars.color.primary.onContainer,
                    fontWeight: 600,
                  }}
                />
              ) : null}
            </Box>
          ) : null}

          <TextField
            label="Amount"
            required
            fullWidth
            value={amountText}
            onChange={(e) => {
              setAmountText(sanitizeDecimalInput(e.target.value, 7));
              setDuplicateWarning(null);
            }}
            error={
              Boolean(fieldErrors.amount) ||
              (amountText.length > 0 && !parsedAmount.ok) ||
              (parsedAmount.ok && allowedCapPaise > 0 && parsedAmount.value > allowedCapPaise)
            }
            helperText={
              fieldErrors.amount ||
              (amountText.length > 0 && !parsedAmount.ok
                ? parsedAmount.message
                : parsedAmount.ok && allowedCapPaise > 0 && parsedAmount.value > allowedCapPaise
                  ? `Exceeds maximum allowed (${formatINR(allowedCapPaise)})`
                  : parsedAmount.ok
                    ? `Recording ${formatINR(parsedAmount.value)}`
                    : 'Enter rupees up to the allowed balance')
            }
            slotProps={{
              htmlInput: { inputMode: 'decimal' },
              input: {
                startAdornment: <InputAdornment position="start">₹</InputAdornment>,
                sx: { fontSize: '1.25rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' },
              },
            }}
          />

          <TextField
            label="Settlement date"
            type="date"
            required
            fullWidth
            value={settledOn}
            onChange={(e) => setSettledOn(e.target.value)}
            error={Boolean(fieldErrors.settledOn)}
            helperText={fieldErrors.settledOn}
            slotProps={{
              htmlInput: { max: todayIst },
              inputLabel: { shrink: true },
            }}
          />

          <TextField
            label="Note (optional)"
            fullWidth
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. UPI transfer, cash"
            error={Boolean(fieldErrors.note)}
            helperText={fieldErrors.note || `${note.trim().length}/140`}
            slotProps={{ htmlInput: { maxLength: 140 } }}
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} disabled={submitting}>
          Cancel
        </Button>
        <Button
          variant="contained"
          disabled={submitting || allowedCapPaise <= 0 || !parsedAmount.ok}
          onClick={() => void submitSettlement(false)}
          startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : null}
          sx={{
            bgcolor: billoVars.color.primary.main,
            color: billoVars.color.primary.on,
          }}
        >
          {submitting ? 'Recording...' : 'Record settlement'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
