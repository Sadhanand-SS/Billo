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
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import { EXPENSE_CATEGORY_LABELS } from '@/domain/expenses/categories';
import { formatINR } from '@/domain/money/paise';
import {
  type SerializedExpenseAuditEntry,
  getExpenseHistoryAction,
} from '@/features/expenses/actions';
import { formatNetDeltaSummary } from '@/features/money/format-net-delta';
import { billoVars } from '@/theme/mui/theme';

function formatIstTimestamp(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));
}

function actionLabel(action: SerializedExpenseAuditEntry['action']): string {
  switch (action) {
    case 'EXPENSE_CREATED':
      return 'Created';
    case 'EXPENSE_UPDATED':
      return 'Edited';
    case 'EXPENSE_DELETED':
      return 'Deleted';
    case 'EXPENSES_ARCHIVED':
      return 'Archived';
    case 'EXPENSES_RESTORED':
      return 'Restored';
  }
}

export function ExpenseHistoryDialog({
  groupId,
  expenseId,
  expenseTitle,
  currentUserId,
  onClose,
}: {
  groupId: string;
  expenseId: string | null;
  expenseTitle: string;
  currentUserId: string;
  onClose: () => void;
}) {
  const [loading, setLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [entries, setEntries] = React.useState<SerializedExpenseAuditEntry[]>([]);

  React.useEffect(() => {
    if (!expenseId) return;
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    void getExpenseHistoryAction(groupId, expenseId)
      .then((res) => {
        if (!active) return;
        setLoading(false);
        if (!res.ok) {
          setErrorMsg(res.message);
          return;
        }
        setEntries(res.data);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
        setErrorMsg('Could not load expense history right now.');
      });
    return () => {
      active = false;
    };
  }, [groupId, expenseId]);

  return (
    <Dialog open={Boolean(expenseId)} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Expense history · {expenseTitle}</DialogTitle>
      <DialogContent dividers>
        {loading ? (
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ py: 3, justifyContent: 'center' }}>
            <CircularProgress size={20} />
            <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
              Loading history...
            </Typography>
          </Stack>
        ) : errorMsg ? (
          <Alert severity="error" icon={<ErrorOutlineRoundedIcon fontSize="inherit" />} role="alert">
            {errorMsg}
          </Alert>
        ) : entries.length === 0 ? (
          <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
            No history events found for this expense.
          </Typography>
        ) : (
          <Stack divider={<Divider sx={{ borderColor: billoVars.color.border.subtle }} />} spacing={2}>
            {entries.map((entry) => {
              const deltaText = formatNetDeltaSummary(entry.netDelta, entry.memberNames, currentUserId);
              const snap = entry.after ?? entry.before;
              return (
                <Box key={entry.id} sx={{ pt: 2, '&:first-of-type': { pt: 0 } }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Chip
                        size="small"
                        label={actionLabel(entry.action)}
                        sx={{
                          fontWeight: 600,
                          bgcolor:
                            entry.action === 'EXPENSE_DELETED'
                              ? billoVars.color.status.error.container
                              : entry.action === 'EXPENSE_UPDATED'
                                ? billoVars.color.secondary.container
                                : billoVars.color.primary.container,
                          color:
                            entry.action === 'EXPENSE_DELETED'
                              ? billoVars.color.status.error.onContainer
                              : entry.action === 'EXPENSE_UPDATED'
                                ? billoVars.color.secondary.onContainer
                                : billoVars.color.primary.onContainer,
                        }}
                      />
                      <Typography variant="body2" fontWeight={600}>
                        {entry.actorName}
                        {entry.actorUserId === currentUserId ? ' (you)' : ''}
                      </Typography>
                    </Stack>
                    <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                      {formatIstTimestamp(entry.occurredAt)}
                    </Typography>
                  </Stack>

                  {entry.action === 'EXPENSE_UPDATED' && entry.before && entry.after ? (
                    <Stack spacing={0.5} sx={{ mt: 1 }}>
                      {entry.before.description !== entry.after.description ? (
                        <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                          Description: &ldquo;{entry.before.description}&rdquo; → &ldquo;{entry.after.description}&rdquo;
                        </Typography>
                      ) : null}
                      {entry.before.amountPaise !== entry.after.amountPaise &&
                      typeof entry.before.amountPaise === 'number' &&
                      typeof entry.after.amountPaise === 'number' ? (
                        <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                          Amount: {formatINR(entry.before.amountPaise)} → {formatINR(entry.after.amountPaise)}
                        </Typography>
                      ) : null}
                      {entry.before.payerUserId !== entry.after.payerUserId ? (
                        <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                          Paid by: {entry.memberNames[entry.before.payerUserId ?? ''] ?? 'Member'} →{' '}
                          {entry.memberNames[entry.after.payerUserId ?? ''] ?? 'Member'}
                        </Typography>
                      ) : null}
                      {entry.before.category !== entry.after.category &&
                      entry.before.category &&
                      entry.after.category ? (
                        <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                          Category: {EXPENSE_CATEGORY_LABELS[entry.before.category]} →{' '}
                          {EXPENSE_CATEGORY_LABELS[entry.after.category]}
                        </Typography>
                      ) : null}
                    </Stack>
                  ) : snap && typeof snap.amountPaise === 'number' ? (
                    <Typography
                      variant="caption"
                      sx={{ color: billoVars.color.text.secondary, display: 'block', mt: 1 }}
                    >
                      {snap.description} · {formatINR(snap.amountPaise)}
                    </Typography>
                  ) : null}

                  <Typography
                    variant="caption"
                    sx={{
                      display: 'block',
                      mt: 0.75,
                      color: billoVars.color.text.secondary,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    Balance effect: {deltaText}
                  </Typography>
                </Box>
              );
            })}
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
