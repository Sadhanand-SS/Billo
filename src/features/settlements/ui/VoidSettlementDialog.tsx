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
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import { formatINR } from '@/domain/money/paise';
import {
  type SerializedSettlementItem,
  voidSettlementAction,
} from '@/features/settlements/actions';
import { billoVars } from '@/theme/mui/theme';

export function VoidSettlementDialog({
  settlement,
  onClose,
  onVoided,
}: {
  settlement: SerializedSettlementItem | null;
  onClose: () => void;
  onVoided: (message: string) => void;
}) {
  const [reason, setReason] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (settlement) {
      setReason('');
      setErrorMsg(null);
    }
  }, [settlement]);

  async function handleVoid() {
    if (!settlement) return;
    const trimmed = reason.trim();
    if (trimmed.length === 0) {
      setErrorMsg('Enter a reason for voiding this settlement.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await voidSettlementAction({
        groupId: settlement.groupId,
        settlementId: settlement.id,
        voidReason: trimmed,
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      onVoided('Settlement voided and balances updated.');
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={Boolean(settlement)} onClose={submitting ? undefined : onClose} fullWidth maxWidth="xs">
      <DialogTitle>Void settlement</DialogTitle>
      <DialogContent dividers>
        {settlement ? (
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            {errorMsg ? (
              <Alert severity="error" icon={<ErrorOutlineRoundedIcon fontSize="inherit" />} role="alert">
                {errorMsg}
              </Alert>
            ) : null}

            <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
              Voiding{' '}
              <strong>
                {settlement.fromName} → {settlement.toName} ({formatINR(settlement.amountPaise)})
              </strong>{' '}
              reverses its effect on group balances. The entry stays visible in history as voided.
            </Typography>

            <TextField
              label="Reason for voiding"
              required
              fullWidth
              autoFocus
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Entered wrong amount"
              helperText={`${reason.trim().length}/140`}
              slotProps={{ htmlInput: { maxLength: 140 } }}
            />
          </Stack>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} disabled={submitting}>
          Keep settlement
        </Button>
        <Button
          variant="contained"
          color="error"
          disabled={submitting || reason.trim().length === 0}
          onClick={() => void handleVoid()}
          startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : null}
        >
          {submitting ? 'Voiding...' : 'Void settlement'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
