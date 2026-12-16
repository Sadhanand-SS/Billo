'use client';

import * as React from 'react';
import Link from 'next/link';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import { billoGlassSurfaceSx, billoVars } from '@/theme/mui/theme';

export default function AppRouteError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [retrying, startRetry] = React.useTransition();

  return (
    <Box
      sx={{
        minHeight: '55dvh',
        display: 'grid',
        placeItems: 'center',
        px: 2,
      }}
    >
      <Paper
        elevation={0}
        sx={{
          ...billoGlassSurfaceSx,
          p: { xs: 3, sm: 4 },
          maxWidth: 480,
          width: '100%',
          borderRadius: 4,
          textAlign: 'center',
        }}
      >
        <Stack spacing={2} alignItems="center">
          <Box
            sx={{
              width: 52,
              height: 52,
              borderRadius: 3,
              display: 'grid',
              placeItems: 'center',
              bgcolor: billoVars.color.status.error.container,
              color: billoVars.color.status.error.onContainer,
            }}
          >
            <ErrorOutlineRoundedIcon aria-hidden />
          </Box>
          <Typography variant="h2" component="h1">
            Something interrupted this page
          </Typography>
          <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
            We could not finish loading the latest data. Your balances and expenses remain safely
            saved.
          </Typography>
          <Stack direction="row" spacing={1.5} sx={{ pt: 1 }}>
            <Button
              variant="contained"
              disabled={retrying}
              startIcon={
                retrying ? <CircularProgress size={16} color="inherit" /> : <RefreshRoundedIcon />
              }
              onClick={() => startRetry(() => reset())}
            >
              {retrying ? 'Retrying…' : 'Try again'}
            </Button>
            <Button component={Link} href="/dashboard" variant="outlined">
              Go to dashboard
            </Button>
          </Stack>
        </Stack>
      </Paper>
    </Box>
  );
}
