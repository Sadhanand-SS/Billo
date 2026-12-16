import Paper from '@mui/material/Paper';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import { billoVars } from '@/theme/mui/theme';

export default function ProfileLoading() {
  return (
    <Stack spacing={3}>
      <Skeleton variant="text" width={220} height={36} />
      {[1, 2, 3].map((k) => (
        <Paper
          key={k}
          elevation={0}
          sx={{
            p: 3,
            borderRadius: 3,
            bgcolor: billoVars.color.surface.raised,
            border: `1px solid ${billoVars.color.border.subtle}`,
          }}
        >
          <Stack spacing={1.5}>
            <Skeleton variant="text" width={160} height={28} />
            <Skeleton variant="text" width="75%" height={20} />
            <Skeleton variant="rounded" width={220} height={44} />
          </Stack>
        </Paper>
      ))}
    </Stack>
  );
}
