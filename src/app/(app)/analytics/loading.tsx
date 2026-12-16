import Box from '@mui/material/Box';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';

export default function AnalyticsLoading() {
  return (
    <Stack spacing={3}>
      <Box>
        <Skeleton variant="text" width={180} height={40} />
        <Skeleton variant="text" width={360} height={22} />
      </Box>
      <Skeleton variant="rounded" height={72} sx={{ borderRadius: 3 }} />
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' },
          gap: 2,
        }}
      >
        {[0, 1, 2, 3].map((k) => (
          <Skeleton key={k} variant="rounded" height={96} sx={{ borderRadius: 3 }} />
        ))}
      </Box>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', lg: '1.25fr 1fr' },
          gap: 2.5,
        }}
      >
        <Skeleton variant="rounded" height={280} sx={{ borderRadius: 3 }} />
        <Skeleton variant="rounded" height={280} sx={{ borderRadius: 3 }} />
      </Box>
    </Stack>
  );
}
