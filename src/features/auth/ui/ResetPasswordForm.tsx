'use client';

import * as React from 'react';
import Link from 'next/link';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import VisibilityOffRoundedIcon from '@mui/icons-material/VisibilityOffRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import { MIN_PASSWORD_LENGTH } from '@/domain/auth/password-policy';
import { consumePasswordResetAction } from '@/features/auth/actions';
import { consumeResetSchema } from '@/features/auth/schemas';
import { billoVars } from '@/theme/mui/theme';

export function ResetPasswordForm({ initialToken }: { initialToken?: string }) {
  const [token, setToken] = React.useState(initialToken ?? '');
  const [newPassword, setNewPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsed = consumeResetSchema.safeParse({ token, newPassword });
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (typeof key === 'string' && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const result = await consumePasswordResetAction(parsed.data);
      if (!result.ok) {
        setFormError(result.message);
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors);
        }
        return;
      }
      setSuccess(true);
    } finally {
      setSubmitting(false);
    }
  }

  if (success) {
    return (
      <Stack spacing={2.5}>
        <Alert
          severity="success"
          icon={<CheckCircleRoundedIcon fontSize="inherit" />}
          role="status"
        >
          Your password has been updated and all previous sessions were signed out.
        </Alert>
        <Button
          component={Link}
          href="/sign-in"
          variant="contained"
          size="large"
          fullWidth
          sx={{
            minHeight: 48,
            bgcolor: billoVars.brand.accent,
            color: billoVars.color.primary.on,
          }}
        >
          Continue to sign in
        </Button>
      </Stack>
    );
  }

  return (
    <Box component="form" onSubmit={handleSubmit} noValidate>
      <Stack spacing={2.5}>
        <Box>
          <Typography variant="h1" component="h1" sx={{ color: billoVars.brand.ink }}>
            Reset password
          </Typography>
          <Typography variant="body2" sx={{ color: billoVars.brand.muted, mt: 0.5 }}>
            Billo doesn&apos;t send automated reset emails yet. Ask the Billo owner for a one-time reset link, then open it or paste the token below.
          </Typography>
        </Box>

        {!initialToken ? (
          <Alert severity="info" icon={<InfoOutlinedIcon fontSize="inherit" />}>
            Reset links are single-use and expire after 1 hour. Setting a new password signs you out on all devices.
          </Alert>
        ) : null}

        {formError ? (
          <Alert
            severity="error"
            icon={<ErrorOutlineRoundedIcon fontSize="inherit" />}
            role="alert"
          >
            {formError}
          </Alert>
        ) : null}

        {!initialToken ? (
          <TextField
            id="reset-token"
            name="token"
            type="text"
            label="One-time reset token"
            required
            fullWidth
            value={token}
            onChange={(e) => setToken(e.target.value)}
            error={Boolean(fieldErrors.token)}
            helperText={fieldErrors.token || 'Paste the token from the link shared by the owner.'}
            slotProps={{
              input: { sx: { fontSize: '1rem' } },
            }}
          />
        ) : null}

        <TextField
          id="reset-new-password"
          name="newPassword"
          type={showPassword ? 'text' : 'password'}
          label="New password"
          autoComplete="new-password"
          required
          fullWidth
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          error={Boolean(fieldErrors.newPassword)}
          helperText={
            fieldErrors.newPassword ||
            `At least ${MIN_PASSWORD_LENGTH} characters.`
          }
          slotProps={{
            input: {
              sx: { fontSize: '1rem' },
              endAdornment: (
                <InputAdornment position="end">
                  <IconButton
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    edge="end"
                    sx={{ minWidth: 44, minHeight: 44 }}
                  >
                    {showPassword ? <VisibilityOffRoundedIcon /> : <VisibilityRoundedIcon />}
                  </IconButton>
                </InputAdornment>
              ),
            },
          }}
        />

        <Button
          type="submit"
          variant="contained"
          size="large"
          fullWidth
          disabled={submitting}
          sx={{
            minHeight: 48,
            bgcolor: billoVars.brand.accent,
            color: billoVars.color.primary.on,
          }}
        >
          {submitting ? (
            <Stack direction="row" spacing={1} alignItems="center">
              <CircularProgress size={18} color="inherit" />
              <span>Updating password…</span>
            </Stack>
          ) : (
            'Set new password'
          )}
        </Button>

        <Typography variant="body2" textAlign="center" sx={{ color: billoVars.brand.muted }}>
          Remembered it?{' '}
          <Typography
            component={Link}
            href="/sign-in"
            variant="body2"
            sx={{
              color: billoVars.brand.accent,
              fontWeight: 600,
              textDecoration: 'none',
              '&:hover': { textDecoration: 'underline' },
            }}
          >
            Back to sign in
          </Typography>
        </Typography>
      </Stack>
    </Box>
  );
}
