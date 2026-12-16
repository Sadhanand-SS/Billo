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
import { safeNextPath } from '@/domain/auth/safe-next-path';
import { signInAction } from '@/features/auth/actions';
import { signInSchema } from '@/features/auth/schemas';
import { billoVars } from '@/theme/mui/theme';

export function SignInForm({ nextPath }: { nextPath?: string }) {
  const router = useRouter();
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsed = signInSchema.safeParse({ email, password });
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
      const result = await signInAction(parsed.data);
      if (!result.ok) {
        setFormError(result.message);
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors);
        }
        return;
      }
      router.replace(safeNextPath(nextPath));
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
            Sign in
          </Typography>
          <Typography variant="body2" sx={{ color: billoVars.brand.muted, mt: 0.5 }}>
            Welcome back. Enter your email and password to open your groups.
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
          id="sign-in-email"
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
          id="sign-in-password"
          name="password"
          type={showPassword ? 'text' : 'password'}
          label="Password"
          autoComplete="current-password"
          required
          fullWidth
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={Boolean(fieldErrors.password)}
          helperText={fieldErrors.password}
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

        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: -1 }}>
          <Typography
            component={Link}
            href="/reset-password"
            variant="body2"
            sx={{
              color: billoVars.brand.accent,
              fontWeight: 500,
              textDecoration: 'none',
              '&:hover': { textDecoration: 'underline' },
            }}
          >
            Forgot password?
          </Typography>
        </Box>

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
              <span>Signing in…</span>
            </Stack>
          ) : (
            'Sign in'
          )}
        </Button>

        <Typography variant="body2" textAlign="center" sx={{ color: billoVars.brand.muted }}>
          New to Billo?{' '}
          <Typography
            component={Link}
            href={(() => {
              const safeNext = safeNextPath(nextPath);
              return safeNext !== '/dashboard'
                ? `/sign-up?next=${encodeURIComponent(safeNext)}`
                : '/sign-up';
            })()}
            variant="body2"
            sx={{
              color: billoVars.brand.accent,
              fontWeight: 600,
              textDecoration: 'none',
              '&:hover': { textDecoration: 'underline' },
            }}
          >
            Create an account
          </Typography>
        </Typography>
      </Stack>
    </Box>
  );
}
