'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import LockResetRoundedIcon from '@mui/icons-material/LockResetRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import PhonelinkEraseRoundedIcon from '@mui/icons-material/PhonelinkEraseRounded';
import { ThemeModeToggle } from '@/components/ThemeModeToggle';
import {
  issuePasswordResetLinkAction,
  signOutAction,
  signOutAllSessionsAction,
} from '@/features/auth/actions';
import { issueResetLinkSchema } from '@/features/auth/schemas';
import { billoGlassCardSx, billoVars } from '@/theme/mui/theme';

export function ProfileSecurityPanel({
  user,
  joinedLabel,
  isOwner,
}: {
  user: { name: string; email: string };
  joinedLabel: string;
  isOwner: boolean;
}) {
  const router = useRouter();
  const [signingOut, setSigningOut] = React.useState(false);
  const [revokingAll, setRevokingAll] = React.useState(false);
  const [sessionFeedback, setSessionFeedback] = React.useState<{
    severity: 'success' | 'error';
    message: string;
  } | null>(null);

  const [targetEmail, setTargetEmail] = React.useState('');
  const [resetFieldError, setResetFieldError] = React.useState<string | null>(null);
  const [resetError, setResetError] = React.useState<string | null>(null);
  const [issuingReset, setIssuingReset] = React.useState(false);
  const [issuedLink, setIssuedLink] = React.useState<{
    url: string;
    targetName: string;
    expiresLabel: string;
  } | null>(null);
  const [copied, setCopied] = React.useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    setSessionFeedback(null);
    try {
      const res = await signOutAction();
      if (!res.ok) {
        setSessionFeedback({ severity: 'error', message: res.message });
        return;
      }
      router.replace('/sign-in');
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  async function handleSignOutAll() {
    setRevokingAll(true);
    setSessionFeedback(null);
    try {
      const res = await signOutAllSessionsAction();
      if (!res.ok) {
        setSessionFeedback({ severity: 'error', message: res.message });
        return;
      }
      router.replace('/sign-in');
      router.refresh();
    } finally {
      setRevokingAll(false);
    }
  }

  async function handleIssueReset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResetFieldError(null);
    setResetError(null);
    setIssuedLink(null);
    setCopied(false);

    const parsed = issueResetLinkSchema.safeParse({ targetEmail });
    if (!parsed.success) {
      setResetFieldError(parsed.error.issues[0]?.message ?? 'Enter a valid email address.');
      return;
    }

    setIssuingReset(true);
    try {
      const res = await issuePasswordResetLinkAction(parsed.data);
      if (!res.ok) {
        setResetError(res.message);
        if (res.fieldErrors?.targetEmail) {
          setResetFieldError(res.fieldErrors.targetEmail);
        }
        return;
      }
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const expiresDate = new Date(res.data.expiresAt);
      const expiresLabel = new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(expiresDate);

      setIssuedLink({
        url: `${origin}${res.data.resetPath}`,
        targetName: res.data.targetName,
        expiresLabel,
      });
      setTargetEmail('');
    } finally {
      setIssuingReset(false);
    }
  }

  async function handleCopy() {
    if (!issuedLink) return;
    await navigator.clipboard.writeText(issuedLink.url);
    setCopied(true);
  }

  return (
    <Stack spacing={3}>
      <Paper
        elevation={0}
        sx={{
          ...billoGlassCardSx,
          p: { xs: 2.5, sm: 3 },
          borderRadius: 3,
        }}
      >
        <Stack spacing={2}>
          <Box>
            <Typography variant="h2" component="h2">
              Account
            </Typography>
            <Typography variant="body2" sx={{ color: billoVars.color.text.secondary, mt: 0.5 }}>
              Signed in and protected by a server-validated session cookie.
            </Typography>
          </Box>

          <Divider sx={{ borderColor: billoVars.color.border.subtle }} />

          <Stack spacing={1.25}>
            <Box>
              <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                Name
              </Typography>
              <Typography variant="body1" fontWeight={600}>
                {user.name}
              </Typography>
            </Box>
            <Box>
              <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                Email
              </Typography>
              <Typography variant="body1">{user.email}</Typography>
            </Box>
            <Box>
              <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                Member since (IST)
              </Typography>
              <Typography variant="body2">{joinedLabel}</Typography>
            </Box>
          </Stack>
        </Stack>
      </Paper>

      <Paper
        elevation={0}
        sx={{
          ...billoGlassCardSx,
          p: { xs: 2.5, sm: 3 },
          borderRadius: 3,
        }}
      >
        <Stack spacing={2}>
          <Box>
            <Typography variant="h2" component="h2">
              Appearance
            </Typography>
            <Typography variant="body2" sx={{ color: billoVars.color.text.secondary, mt: 0.5 }}>
              Choose Light, Dark, or match your device automatically. Saved to your account across devices.
            </Typography>
          </Box>
          <Box sx={{ maxWidth: 360 }}>
            <ThemeModeToggle variant="segmented" />
          </Box>
        </Stack>
      </Paper>

      <Paper
        elevation={0}
        sx={{
          ...billoGlassCardSx,
          p: { xs: 2.5, sm: 3 },
          borderRadius: 3,
        }}
      >
        <Stack spacing={2}>
          <Box>
            <Typography variant="h2" component="h2">
              Sessions &amp; security
            </Typography>
            <Typography variant="body2" sx={{ color: billoVars.color.text.secondary, mt: 0.5 }}>
              Sign out on this device or revoke every active session across phones and browsers.
            </Typography>
          </Box>

          {sessionFeedback ? (
            <Alert
              severity={sessionFeedback.severity}
              icon={
                sessionFeedback.severity === 'error' ? (
                  <ErrorOutlineRoundedIcon fontSize="inherit" />
                ) : (
                  <CheckCircleRoundedIcon fontSize="inherit" />
                )
              }
            >
              {sessionFeedback.message}
            </Alert>
          ) : null}

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <Button
              variant="outlined"
              startIcon={signingOut ? <CircularProgress size={16} /> : <LogoutRoundedIcon />}
              onClick={handleSignOut}
              disabled={signingOut || revokingAll}
              sx={{
                minHeight: 44,
                borderColor: billoVars.color.border.strong,
                color: billoVars.color.text.primary,
              }}
            >
              Sign out
            </Button>

            <Button
              variant="outlined"
              color="error"
              startIcon={revokingAll ? <CircularProgress size={16} /> : <PhonelinkEraseRoundedIcon />}
              onClick={handleSignOutAll}
              disabled={signingOut || revokingAll}
              sx={{
                minHeight: 44,
              }}
            >
              Sign out of all devices
            </Button>
          </Stack>
        </Stack>
      </Paper>

      {isOwner ? (
        <Paper
          elevation={0}
          sx={{
            ...billoGlassCardSx,
            p: { xs: 2.5, sm: 3 },
            borderRadius: 3,
          }}
        >
          <Box component="form" onSubmit={handleIssueReset} noValidate>
            <Stack spacing={2}>
              <Box>
                <Stack direction="row" spacing={1} alignItems="center">
                  <LockResetRoundedIcon sx={{ color: billoVars.color.primary.main }} />
                  <Typography variant="h2" component="h2">
                    Owner: issue one-time reset link
                  </Typography>
                </Stack>
                <Typography variant="body2" sx={{ color: billoVars.color.text.secondary, mt: 0.5 }}>
                  Generate a single-use, 1-hour password reset link for a friend and share it in chat.
                </Typography>
              </Box>

              {resetError ? (
                <Alert
                  severity="error"
                  icon={<ErrorOutlineRoundedIcon fontSize="inherit" />}
                  role="alert"
                >
                  {resetError}
                </Alert>
              ) : null}

              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'flex-start' }}>
                <TextField
                  id="owner-reset-target-email"
                  name="targetEmail"
                  type="email"
                  label="Friend's account email"
                  fullWidth
                  value={targetEmail}
                  onChange={(e) => setTargetEmail(e.target.value)}
                  error={Boolean(resetFieldError)}
                  helperText={resetFieldError}
                  slotProps={{
                    input: { sx: { fontSize: '1rem' } },
                  }}
                />
                <Button
                  type="submit"
                  variant="contained"
                  disabled={issuingReset}
                  startIcon={issuingReset ? <CircularProgress size={16} color="inherit" /> : undefined}
                  sx={{
                    minHeight: 56,
                    px: 3,
                    flexShrink: 0,
                    bgcolor: billoVars.color.primary.main,
                    color: billoVars.color.primary.on,
                  }}
                >
                  {issuingReset ? 'Generating…' : 'Create reset link'}
                </Button>
              </Stack>

              {issuedLink ? (
                <Alert
                  severity="success"
                  icon={<CheckCircleRoundedIcon fontSize="inherit" />}
                  sx={{ alignItems: 'flex-start' }}
                >
                  <Stack spacing={1}>
                    <Typography variant="body2" fontWeight={600}>
                      One-time link ready for {issuedLink.targetName} (expires {issuedLink.expiresLabel} IST)
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{
                        wordBreak: 'break-all',
                        fontFamily: 'monospace',
                        display: 'block',
                      }}
                    >
                      {issuedLink.url}
                    </Typography>
                    <Box>
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<ContentCopyRoundedIcon />}
                        onClick={handleCopy}
                        sx={{ minHeight: 40 }}
                      >
                        {copied ? 'Copied link' : 'Copy reset link'}
                      </Button>
                    </Box>
                  </Stack>
                </Alert>
              ) : null}
            </Stack>
          </Box>
        </Paper>
      ) : null}
    </Stack>
  );
}
