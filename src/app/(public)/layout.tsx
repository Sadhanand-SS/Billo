import * as React from 'react';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { BilloWordmark } from '@/components/BilloWordmark';
import { ThemeModeToggle } from '@/components/ThemeModeToggle';
import { billoVars } from '@/theme/mui/theme';

export default function PublicAuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Box
      sx={{
        minHeight: '100dvh',
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        px: 2,
        py: 4,
        bgcolor: billoVars.brand.paper,
        color: billoVars.brand.ink,
      }}
    >
      <Box sx={{ position: 'absolute', top: 16, right: 16 }}>
        <ThemeModeToggle variant="icon" persistOnServer={false} />
      </Box>
      <Box sx={{ width: '100%', maxWidth: 440 }}>
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            mb: 3,
            gap: 1,
          }}
        >
          <BilloWordmark size="lg" />
          <Typography variant="body2" sx={{ color: billoVars.brand.muted, maxWidth: '34ch' }}>
            Shared expenses for friends, without the maths headaches.
          </Typography>
        </Box>

        <Paper
          elevation={0}
          sx={{
            p: { xs: 2.5, sm: 3.5 },
            borderRadius: 3,
            bgcolor: billoVars.brand.surface,
            border: `1px solid ${billoVars.brand.border}`,
            boxShadow: billoVars.shadow[2],
          }}
        >
          {children}
        </Paper>
      </Box>
    </Box>
  );
}
