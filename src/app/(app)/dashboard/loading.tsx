import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import { billoVars } from '@/theme/mui/theme';

export default function DashboardLoading() {
  return (
    <Stack spacing={3.5}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2}>
        <Box>
          <Skeleton variant="text" width={240} height={38} />
          <Skeleton variant="text" width={300} height={22} />
        </Box>
        <Skeleton variant="rounded" width={150} height={44} sx={{ borderRadius: 2.5 }} />
      </Stack>

      <Paper
        elevation={0}
        sx={{
          p: { xs: 2.5, sm: 3.5 },
          borderRadius: 4,
          bgcolor: billoVars.color.surface.raised,
          border: `1px solid ${billoVars.color.border.subtle}`,
        }}
      >
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: '1.35fr 1fr' },
            gap: 3,
          }}
        >
          <Stack spacing={1.5}>
            <Skeleton variant="rounded" width={130} height={26} sx={{ borderRadius: 99 }} />
            <Skeleton variant="text" width={190} height={52} />
            <Skeleton variant="rounded" width="100%" height={10} sx={{ borderRadius: 99 }} />
          </Stack>
          <Skeleton variant="rounded" height={128} sx={{ borderRadius: 3 }} />
        </Box>
      </Paper>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', lg: '1.25fr 1fr' },
          gap: 2,
        }}
      >
        <Skeleton variant="rounded" height={250} sx={{ borderRadius: 3 }} />
        <Skeleton variant="rounded" height={250} sx={{ borderRadius: 3 }} />
      </Box>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' },
          gap: 2,
        }}
      >
        {[0, 1, 2, 3].map((k) => (
          <Skeleton key={k} variant="rounded" height={116} sx={{ borderRadius: 3 }} />
        ))}
      </Box>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' },
          gap: 2,
        }}
      >
        {[0, 1, 2].map((k) => (
          <Skeleton key={k} variant="rounded" height={164} sx={{ borderRadius: 3 }} />
        ))}
      </Box>
    </Stack>
  );
}
