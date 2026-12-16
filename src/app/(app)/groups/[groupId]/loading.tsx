import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import { billoVars } from '@/theme/mui/theme';

export default function GroupDetailLoading() {
  return (
    <Stack spacing={3}>
      <Box>
        <Skeleton variant="text" width={120} height={28} />
        <Skeleton variant="text" width={240} height={38} />
      </Box>
      <Skeleton variant="rounded" width="100%" height={48} sx={{ borderRadius: 2 }} />
      <Paper
        elevation={0}
        sx={{
          p: 2.5,
          borderRadius: 3,
          bgcolor: billoVars.color.surface.raised,
          border: `1px solid ${billoVars.color.border.subtle}`,
        }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2}>
          <Stack direction="row" spacing={3}>
            <Skeleton variant="text" width={90} height={42} />
            <Skeleton variant="text" width={90} height={42} />
            <Skeleton variant="text" width={90} height={42} />
          </Stack>
          <Stack direction="row" spacing={1.25}>
            <Skeleton variant="rounded" width={96} height={44} sx={{ borderRadius: 2 }} />
            <Skeleton variant="rounded" width={132} height={44} sx={{ borderRadius: 2 }} />
          </Stack>
        </Stack>
      </Paper>
      <Paper
        elevation={0}
        sx={{
          p: 2.5,
          borderRadius: 3,
          bgcolor: billoVars.color.surface.raised,
          border: `1px solid ${billoVars.color.border.subtle}`,
        }}
      >
        <Stack spacing={2}>
          {[0, 1, 2].map((k) => (
            <Skeleton key={k} variant="rounded" height={64} sx={{ borderRadius: 2 }} />
          ))}
        </Stack>
      </Paper>
    </Stack>
  );
}
