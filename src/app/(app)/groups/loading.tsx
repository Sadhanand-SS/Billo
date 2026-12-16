import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import { billoVars } from '@/theme/mui/theme';

export default function GroupsLoading() {
  return (
    <Stack spacing={3}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Box>
          <Skeleton variant="text" width={140} height={36} />
          <Skeleton variant="text" width={280} height={20} />
        </Box>
        <Skeleton variant="rounded" width={140} height={44} sx={{ borderRadius: 2.5 }} />
      </Stack>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: '1fr',
            sm: 'repeat(2, minmax(0, 1fr))',
            lg: 'repeat(3, minmax(0, 1fr))',
          },
          gap: 2,
        }}
      >
        {[1, 2, 3].map((k) => (
          <Paper
            key={k}
            elevation={0}
            sx={{
              p: 2.5,
              borderRadius: 3,
              bgcolor: billoVars.color.surface.raised,
              border: `1px solid ${billoVars.color.border.subtle}`,
            }}
          >
            <Skeleton variant="text" width="60%" height={28} />
            <Skeleton variant="text" width="85%" height={20} />
            <Skeleton variant="text" width="40%" height={18} sx={{ mt: 2 }} />
          </Paper>
        ))}
      </Box>
    </Stack>
  );
}
