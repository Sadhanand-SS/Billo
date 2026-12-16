import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { billoVars } from '@/theme/mui/theme';

export function BilloWordmark({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const iconSize = size === 'sm' ? 22 : size === 'lg' ? 34 : 26;
  const fontSize = size === 'sm' ? '1.25rem' : size === 'lg' ? '1.875rem' : '1.5rem';

  return (
    <Box
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 1,
        userSelect: 'none',
      }}
    >
      <Box
        component="svg"
        viewBox="0 0 32 32"
        width={iconSize}
        height={iconSize}
        aria-hidden="true"
        sx={{
          color: billoVars.brand.accent,
          flexShrink: 0,
        }}
      >
        <rect x="2" y="2" width="28" height="28" rx="9" fill="currentColor" />
        <path
          d="M11 9.5v13m0-7.25c0-2.1 1.6-3.5 3.8-3.5 2.3 0 4.2 1.7 4.2 4.1 0 2.45-1.9 4.15-4.2 4.15-2.2 0-3.8-1.4-3.8-3.5"
          fill="none"
          stroke={billoVars.brand.paper}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="21.5" cy="10.5" r="2" fill={billoVars.brand.paper} />
      </Box>
      <Typography
        component="span"
        sx={{
          fontFamily: 'var(--font-bricolage), var(--font-inter), sans-serif',
          fontWeight: 700,
          fontSize,
          lineHeight: 1,
          letterSpacing: '-0.03em',
          color: billoVars.brand.ink,
        }}
      >
        billo
      </Typography>
    </Box>
  );
}
