'use client';

import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { ThemeTokens } from '../tokens/types';

export function ThemePreviewFrame({
  tokens,
  scheme,
  paletteName,
}: {
  tokens: ThemeTokens;
  scheme: 'light' | 'dark';
  paletteName: string;
}) {
  return (
    <Box
      sx={{
        borderRadius: 3,
        overflow: 'hidden',
        border: `1px solid ${tokens.color.border.subtle}`,
        backgroundColor: tokens.color.surface.base,
        backgroundImage: tokens.gradient.background,
        color: tokens.color.text.primary,
        p: 1.5,
        transition: 'background-color 180ms ease, border-color 180ms ease',
      }}
    >
      {/* Glass Header */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 1.5,
          py: 1,
          mb: 1.5,
          borderRadius: 2,
          backgroundColor: tokens.color.glass.fill,
          backdropFilter: `blur(${tokens.effect.glass.blur})`,
          WebkitBackdropFilter: `blur(${tokens.effect.glass.blur})`,
          border: `1px solid ${tokens.color.glass.border}`,
          boxShadow: `inset 0 1px 0 ${tokens.color.glass.highlight}`,
        }}
      >
        <Stack direction="row" alignItems="center" spacing={1}>
          <Box
            sx={{
              width: 10,
              height: 10,
              borderRadius: '50%',
              backgroundColor: tokens.color.primary.main,
            }}
          />
          <Typography
            variant="caption"
            sx={{
              fontWeight: 700,
              letterSpacing: '-0.01em',
              color: tokens.color.text.primary,
            }}
          >
            {paletteName || 'Untitled'} · {scheme === 'light' ? 'Light' : 'Dark'}
          </Typography>
        </Stack>
        <Chip
          size="small"
          label="Synced"
          sx={{
            height: 20,
            fontSize: '0.6875rem',
            fontWeight: 600,
            backgroundColor: tokens.color.status.success.container,
            color: tokens.color.status.success.onContainer,
          }}
        />
      </Box>

      {/* Main Preview Card */}
      <Box
        sx={{
          borderRadius: 2.5,
          p: 1.5,
          backgroundColor: tokens.color.surface.raised,
          border: `1px solid ${tokens.color.border.subtle}`,
          boxShadow: tokens.shadow[1],
          mb: 1.25,
        }}
      >
        <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={1}>
          <Box>
            <Typography
              variant="caption"
              sx={{
                color: tokens.color.text.secondary,
                display: 'block',
                fontSize: '0.6875rem',
              }}
            >
              Group balance
            </Typography>
            <Typography
              variant="subtitle1"
              sx={{
                color: tokens.color.text.primary,
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                lineHeight: 1.25,
              }}
            >
              ₹2,450.00
            </Typography>
          </Box>
          <Box
            component="span"
            sx={{
              px: 1.25,
              py: 0.5,
              borderRadius: 99,
              fontSize: '0.75rem',
              fontWeight: 600,
              backgroundColor: tokens.color.primary.main,
              color: tokens.color.primary.on,
            }}
          >
            Settle up
          </Box>
        </Stack>

        <Stack direction="row" spacing={0.75} sx={{ mt: 1.25, flexWrap: 'wrap', gap: 0.75 }}>
          <Box
            component="span"
            sx={{
              px: 1,
              py: 0.35,
              borderRadius: 1.5,
              fontSize: '0.6875rem',
              fontWeight: 600,
              backgroundColor: tokens.color.secondary.container,
              color: tokens.color.secondary.onContainer,
            }}
          >
            Dinner · 4 split
          </Box>
          <Box
            component="span"
            sx={{
              px: 1,
              py: 0.35,
              borderRadius: 1.5,
              fontSize: '0.6875rem',
              fontWeight: 600,
              backgroundColor: tokens.color.tertiary.container,
              color: tokens.color.tertiary.onContainer,
            }}
          >
            Goa trip
          </Box>
          <Box
            component="span"
            sx={{
              px: 1,
              py: 0.35,
              borderRadius: 1.5,
              fontSize: '0.6875rem',
              fontWeight: 600,
              backgroundColor: tokens.color.status.error.container,
              color: tokens.color.status.error.onContainer,
            }}
          >
            You owe ₹420
          </Box>
        </Stack>
      </Box>

      {/* Chart series & status dots strip */}
      <Box
        sx={{
          borderRadius: 2,
          px: 1.25,
          py: 1,
          backgroundColor: tokens.color.surface.sunken,
          border: `1px solid ${tokens.color.border.subtle}`,
        }}
      >
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
          <Stack direction="row" alignItems="flex-end" spacing={0.5} sx={{ height: 22 }}>
            {[0.9, 0.65, 0.78, 0.45, 0.6].map((h, i) => (
              <Box
                key={i}
                sx={{
                  width: 8,
                  height: `${Math.round(h * 20)}px`,
                  borderRadius: 0.75,
                  backgroundColor: tokens.color.chart.series[i] ?? tokens.color.primary.main,
                }}
              />
            ))}
          </Stack>
          <Stack direction="row" spacing={0.5} alignItems="center">
            {(
              [
                tokens.color.status.success.main,
                tokens.color.status.warning.main,
                tokens.color.status.error.main,
                tokens.color.status.info.main,
              ] as const
            ).map((c, idx) => (
              <Box
                key={idx}
                sx={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  backgroundColor: c,
                }}
              />
            ))}
          </Stack>
        </Stack>
      </Box>
    </Box>
  );
}
