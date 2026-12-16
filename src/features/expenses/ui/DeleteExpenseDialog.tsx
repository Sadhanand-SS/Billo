'use client';

import * as React from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { computeExpenseEffectDelta } from '@/domain/expense-edit/expense-edit-rules';
import { formatINR } from '@/domain/money/paise';
import {
  type SerializedExpenseItem,
  deleteExpenseAction,
} from '@/features/expenses/actions';
import { formatNetDeltaSummary } from '@/features/money/format-net-delta';
import { billoVars } from '@/theme/mui/theme';

export function DeleteExpenseDialog({
  expense,
  currentUserId,
  memberNames,
  hasGroupSettlements,
  onClose,
  onDeleted,
  onStaleReload,
}: {
  expense: SerializedExpenseItem | null;
  currentUserId: string;
  memberNames: ReadonlyMap<string, string>;
  hasGroupSettlements: boolean;
  onClose: () => void;
  onDeleted: (message: string) => void;
  onStaleReload: (message: string) => void;
}) {
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (expense) setErrorMsg(null);
  }, [expense]);

  const effectDelta = React.useMemo(() => {
    if (!expense) return null;
    return computeExpenseEffectDelta({
      oldExpense: {
        payerUserId: expense.payerUserId,
        amountPaise: expense.amountPaise,
        splits: expense.splits.map((s) => ({ userId: s.userId, sharePaise: s.sharePaise })),
      },
      newExpense: null,
    });
  }, [expense]);

  async function handleDelete() {
    if (!expense) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await deleteExpenseAction({
        groupId: expense.groupId,
        expenseId: expense.id,
        expectedVersion: expense.version,
      });
      if (!res.ok) {
        if (res.code === 'STALE_VERSION') {
          onStaleReload(res.message);
          onClose();
          return;
        }
        setErrorMsg(res.message);
        return;
      }
      const summary = formatNetDeltaSummary(res.data.netDelta, memberNames, currentUserId);
      onDeleted(
        summary === 'No balance changes'
          ? `Deleted "${expense.description}".`
          : `Deleted "${expense.description}" (${summary}).`,
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={Boolean(expense)} onClose={submitting ? undefined : onClose} fullWidth maxWidth="xs">
      <DialogTitle>Delete expense</DialogTitle>
      <DialogContent dividers>
        {expense ? (
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            {errorMsg ? (
              <Alert severity="error" icon={<ErrorOutlineRoundedIcon fontSize="inherit" />} role="alert">
                {errorMsg}
              </Alert>
            ) : null}

            <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
              Are you sure you want to delete{' '}
              <strong>
                {expense.description} ({formatINR(expense.amountPaise)})
              </strong>
              ? It will be removed from group balances and spending totals while staying visible in audit history.
            </Typography>

            {effectDelta ? (
              <Alert severity="info" icon={<InfoOutlinedIcon fontSize="inherit" />}>
                <Typography variant="body2" fontWeight={600}>
                  Balance effect: {formatNetDeltaSummary(effectDelta, memberNames, currentUserId)}
                </Typography>
                {hasGroupSettlements ? (
                  <Typography variant="caption" sx={{ display: 'block', mt: 0.25 }}>
                    Settlements stay as recorded. Balances will recalculate automatically.
                  </Typography>
                ) : null}
              </Alert>
            ) : null}
          </Stack>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} disabled={submitting}>
          Cancel
        </Button>
        <Button
          variant="contained"
          color="error"
          disabled={submitting}
          onClick={() => void handleDelete()}
          startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : null}
        >
          {submitting ? 'Deleting...' : 'Delete expense'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
