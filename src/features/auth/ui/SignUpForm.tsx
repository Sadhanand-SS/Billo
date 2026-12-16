'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import VisibilityOffRoundedIcon from '@mui/icons-material/VisibilityOffRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import { MIN_PASSWORD_LENGTH } from '@/domain/auth/password-policy';
import { safeNextPath } from '@/domain/auth/safe-next-path';
import { signUpAction } from '@/features/auth/actions';
import { signUpSchema } from '@/features/auth/schemas';
import { billoVars } from '@/theme/mui/theme';

export function SignUpForm({
  nextPath,
  registrationMode = 'INVITE_REQUIRED',
  inviteToken,
  rateLimited = false,
}: {
  nextPath?: string;
  registrationMode?: 'BOOTSTRAP' | 'INVITED' | 'INVITE_REQUIRED';
  inviteToken?: string | null;
  rateLimited?: boolean;
}) {
  const safeNext = safeNextPath(nextPath);
  const router = useRouter();
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  if (registrationMode === 'INVITE_REQUIRED') {
    return (
      <Stack spacing={2.5}>
        <Box>
          <Typography variant="h1" component="h1" sx={{ color: billoVars.brand.ink }}>
            Invite-only access
          </Typography>
          <Typography variant="body2" sx={{ color: billoVars.brand.muted, mt: 0.75 }}>
            Billo is private for friends. You need a valid group invitation link to create a new
            account.
          </Typography>
        </Box>

        <Alert severity={rateLimited ? 'warning' : 'info'}>
          {rateLimited
            ? 'Too many invitation checks from this connection. Try again in a few minutes.'
            : 'Ask a group member to send you an invite link, or sign in if you already have an account.'}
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
          Go to sign in
        </Button>
      </Stack>
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsed = signUpSchema.safeParse({
      name,
      email,
      password,
      inviteToken: inviteToken ?? undefined,
      nextPath: safeNext,
    });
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
      const result = await signUpAction(parsed.data);
      if (!result.ok) {
        setFormError(result.message);
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors);
        }
        return;
      }
      router.replace(safeNext);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Box component="form" onSubmit={handleSubmit} noValidate>
      <Stack spacing={2.5}>
        <Box>
          <Typography variant="h1" component="h1" sx={{ color: billoVars.brand.ink }}>
            Create account
          </Typography>
          <Typography variant="body2" sx={{ color: billoVars.brand.muted, mt: 0.5 }}>
            {registrationMode === 'BOOTSTRAP'
              ? 'Create the first Billo account. Future accounts will require an invitation link.'
              : 'Set up your Billo account with your name, email, and a strong password.'}
          </Typography>
        </Box>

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
          id="sign-up-name"
          name="name"
          type="text"
          label="Your name"
          autoComplete="name"
          required
          fullWidth
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={Boolean(fieldErrors.name)}
          helperText={fieldErrors.name || 'Friends see this name on expenses and balances.'}
          slotProps={{
            input: { sx: { fontSize: '1rem' } },
          }}
        />

        <TextField
          id="sign-up-email"
          name="email"
          type="email"
          label="Email address"
          autoComplete="email"
          required
          fullWidth
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={Boolean(fieldErrors.email)}
          helperText={fieldErrors.email}
          slotProps={{
            input: { sx: { fontSize: '1rem' } },
          }}
        />

        <TextField
          id="sign-up-password"
          name="password"
          type={showPassword ? 'text' : 'password'}
          label="Password"
          autoComplete="new-password"
          required
          fullWidth
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={Boolean(fieldErrors.password)}
          helperText={
            fieldErrors.password ||
            `At least ${MIN_PASSWORD_LENGTH} characters. Use a memorable phrase.`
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
              <span>Creating account…</span>
            </Stack>
          ) : (
            'Create account'
          )}
        </Button>

        <Typography variant="body2" textAlign="center" sx={{ color: billoVars.brand.muted }}>
          Already have an account?{' '}
          <Typography
            component={Link}
            href={
              safeNext !== '/dashboard'
                ? `/sign-in?next=${encodeURIComponent(safeNext)}`
                : '/sign-in'
            }
            variant="body2"
            sx={{
              color: billoVars.brand.accent,
              fontWeight: 600,
              textDecoration: 'none',
              '&:hover': { textDecoration: 'underline' },
            }}
          >
            Sign in
          </Typography>
        </Typography>
      </Stack>
    </Box>
  );
}
