'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import GroupAddRoundedIcon from '@mui/icons-material/GroupAddRounded';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import type { InvitationPreviewResult } from '@/application/use-cases/groups/invitation-use-cases';
import { acceptInvitationAction, declineInvitationAction } from '@/features/groups/actions';
import { billoVars } from '@/theme/mui/theme';

export function InvitationLandingCard({
  rawToken,
  preview,
  errorMessage,
  isSignedIn,
  signedInUserName,
}: {
  rawToken: string;
  preview: InvitationPreviewResult | null;
  errorMessage: string | null;
  isSignedIn: boolean;
  signedInUserName: string | null;
}) {
  const router = useRouter();
  const [submitting, setSubmitting] = React.useState<'accept' | 'decline' | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [declined, setDeclined] = React.useState(false);

  const invitePath = `/invite/${encodeURIComponent(rawToken)}`;

  if (errorMessage || !preview) {
    return (
      <Stack spacing={2.5}>
        <Typography variant="h1" component="h1" sx={{ color: billoVars.brand.ink }}>
          Group invitation
        </Typography>
        <Alert
          severity="error"
          icon={<ErrorOutlineRoundedIcon fontSize="inherit" />}
          role="alert"
        >
          {errorMessage ?? 'This invitation link is invalid, expired, or has been revoked.'}
        </Alert>
        <Button
          component={Link}
          href={isSignedIn ? '/groups' : '/sign-in'}
          variant="contained"
          fullWidth
          sx={{
            minHeight: 48,
            bgcolor: billoVars.brand.accent,
            color: billoVars.color.primary.on,
          }}
        >
          {isSignedIn ? 'Go to your groups' : 'Go to sign in'}
        </Button>
      </Stack>
    );
  }

  if (preview.state !== 'OPEN' || preview.groupArchived) {
    const unavailableReason =
      preview.groupArchived
        ? 'This group is archived and cannot accept new members right now.'
        : preview.state === 'EXHAUSTED'
          ? 'This invitation link has reached its maximum number of uses.'
          : 'This invitation link is invalid, expired, or has been revoked.';

    return (
      <Stack spacing={2.5}>
        <Typography variant="h1" component="h1" sx={{ color: billoVars.brand.ink }}>
          {preview.groupName}
        </Typography>
        <Alert severity="warning" icon={<InfoOutlinedIcon fontSize="inherit" />}>
          {unavailableReason}
        </Alert>
        <Button
          component={Link}
          href={isSignedIn ? '/groups' : '/sign-in'}
          variant="contained"
          fullWidth
          sx={{
            minHeight: 48,
            bgcolor: billoVars.brand.accent,
            color: billoVars.color.primary.on,
          }}
        >
          {isSignedIn ? 'Back to groups' : 'Sign in'}
        </Button>
      </Stack>
    );
  }

  if (declined) {
    return (
      <Stack spacing={2.5}>
        <Typography variant="h1" component="h1" sx={{ color: billoVars.brand.ink }}>
          Invitation declined
        </Typography>
        <Alert severity="info" icon={<CheckCircleRoundedIcon fontSize="inherit" />}>
          You declined the invitation to {preview.groupName}. You were not added to the group.
        </Alert>
        <Button
          component={Link}
          href="/groups"
          variant="contained"
          fullWidth
          sx={{
            minHeight: 48,
            bgcolor: billoVars.brand.accent,
            color: billoVars.color.primary.on,
          }}
        >
          Go to your groups
        </Button>
      </Stack>
    );
  }

  async function handleAccept() {
    setActionError(null);
    setSubmitting('accept');
    try {
      const res = await acceptInvitationAction({ token: rawToken });
      if (!res.ok) {
        if (res.code === 'ALREADY_MEMBER' && preview) {
          router.replace(`/groups/${preview.groupId}`);
          router.refresh();
          return;
        }
        setActionError(res.message);
        return;
      }
      router.replace(`/groups/${res.data.groupId}`);
      router.refresh();
    } finally {
      setSubmitting(null);
    }
  }

  async function handleDecline() {
    setActionError(null);
    setSubmitting('decline');
    try {
      const res = await declineInvitationAction({ token: rawToken });
      if (!res.ok) {
        setActionError(res.message);
        return;
      }
      setDeclined(true);
    } finally {
      setSubmitting(null);
    }
  }

  const expiresLabel = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(preview.expiresAt));

  return (
    <Stack spacing={2.5}>
      <Box>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
          <GroupAddRoundedIcon sx={{ color: billoVars.brand.accent }} />
          <Typography variant="caption" sx={{ color: billoVars.brand.muted, fontWeight: 600 }}>
            GROUP INVITATION
          </Typography>
        </Stack>
        <Typography variant="h1" component="h1" sx={{ color: billoVars.brand.ink }}>
          Join {preview.groupName}
        </Typography>
        <Typography variant="body2" sx={{ color: billoVars.brand.muted, mt: 0.75 }}>
          {preview.inviterName} invited you to share expenses in {preview.groupName}. Expires {expiresLabel} IST.
        </Typography>
      </Box>

      {actionError ? (
        <Alert
          severity="error"
          icon={<ErrorOutlineRoundedIcon fontSize="inherit" />}
          role="alert"
        >
          {actionError}
        </Alert>
      ) : null}

      {!isSignedIn ? (
        <Stack spacing={1.5}>
          <Alert severity="info" icon={<InfoOutlinedIcon fontSize="inherit" />}>
            Sign in or create an account first, then choose Accept or Decline.
          </Alert>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <Button
              component={Link}
              href={`/sign-in?next=${encodeURIComponent(invitePath)}`}
              variant="contained"
              fullWidth
              sx={{
                minHeight: 48,
                bgcolor: billoVars.brand.accent,
                color: billoVars.color.primary.on,
              }}
            >
              Sign in
            </Button>
            <Button
              component={Link}
              href={`/sign-up?next=${encodeURIComponent(invitePath)}`}
              variant="outlined"
              fullWidth
              sx={{
                minHeight: 48,
                borderColor: billoVars.brand.border,
                color: billoVars.brand.ink,
              }}
            >
              Create account
            </Button>
          </Stack>
        </Stack>
      ) : (
        <Stack spacing={1.5}>
          <Typography variant="caption" sx={{ color: billoVars.brand.muted }}>
            Signed in as {signedInUserName}
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <Button
              variant="contained"
              fullWidth
              disabled={submitting !== null}
              startIcon={submitting === 'accept' ? <CircularProgress size={16} color="inherit" /> : undefined}
              onClick={handleAccept}
              sx={{
                minHeight: 48,
                bgcolor: billoVars.brand.accent,
                color: billoVars.color.primary.on,
              }}
            >
              {submitting === 'accept' ? 'Joining…' : 'Accept invitation'}
            </Button>
            <Button
              variant="outlined"
              fullWidth
              disabled={submitting !== null}
              startIcon={submitting === 'decline' ? <CircularProgress size={16} color="inherit" /> : undefined}
              onClick={handleDecline}
              sx={{
                minHeight: 48,
                borderColor: billoVars.brand.border,
                color: billoVars.brand.ink,
              }}
            >
              {submitting === 'decline' ? 'Declining…' : 'Decline'}
            </Button>
          </Stack>
        </Stack>
      )}
    </Stack>
  );
}
