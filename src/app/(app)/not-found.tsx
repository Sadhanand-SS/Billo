import Link from 'next/link';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { billoGlassSurfaceSx, billoVars } from '@/theme/mui/theme';

export default function AppNotFound() {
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
          maxWidth: 460,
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
              bgcolor: billoVars.color.secondary.container,
              color: billoVars.color.secondary.onContainer,
            }}
          >
            <LockOutlinedIcon aria-hidden />
          </Box>
          <Typography variant="h2" component="h1">
            This page isn&apos;t available to you
          </Typography>
          <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
            The link may have moved, or you do not currently have access to view this resource.
          </Typography>
          <Stack direction="row" spacing={1.5} sx={{ pt: 1 }}>
            <Button component={Link} href="/dashboard" variant="contained">
              Dashboard
            </Button>
            <Button component={Link} href="/groups" variant="outlined">
              Your groups
            </Button>
          </Stack>
        </Stack>
      </Paper>
    </Box>
  );
}
