import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import { billoVars } from '@/theme/mui/theme';

export default function ActivityLoading() {
  return (
    <Stack spacing={3}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'stretch', sm: 'center' }}
        spacing={2}
      >
        <Box>
          <Skeleton variant="text" width={140} height={38} />
          <Skeleton variant="text" width={360} height={22} />
        </Box>
        <Skeleton variant="rounded" width={220} height={40} sx={{ borderRadius: 2 }} />
      </Stack>

      <Paper
        elevation={0}
        sx={{
          p: 2.5,
          borderRadius: 3,
          bgcolor: billoVars.color.surface.raised,
          border: `1px solid ${billoVars.color.border.subtle}`,
        }}
      >
        <Stack spacing={2.5}>
          {[0, 1, 2, 3, 4].map((idx) => (
            <Box key={idx}>
              <Stack direction="row" justifyContent="space-between" spacing={1}>
                <Stack direction="row" spacing={1}>
                  <Skeleton variant="rounded" width={110} height={24} sx={{ borderRadius: 99 }} />
                  <Skeleton variant="rounded" width={96} height={24} sx={{ borderRadius: 99 }} />
                </Stack>
                <Skeleton variant="text" width={120} height={20} />
              </Stack>
              <Skeleton variant="text" width="65%" height={24} sx={{ mt: 1 }} />
              <Skeleton variant="text" width="42%" height={18} />
            </Box>
          ))}
        </Stack>
      </Paper>
    </Stack>
  );
}
