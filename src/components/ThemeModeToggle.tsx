'use client';

import * as React from 'react';
import IconButton from '@mui/material/IconButton';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import { useColorScheme } from '@mui/material/styles';
import DarkModeRoundedIcon from '@mui/icons-material/DarkModeRounded';
import LightModeRoundedIcon from '@mui/icons-material/LightModeRounded';
import SettingsBrightnessRoundedIcon from '@mui/icons-material/SettingsBrightnessRounded';
import { setThemeModeAction } from '@/features/appearance/actions';
import { billoVars } from '@/theme/mui/theme';

export type ClientThemeMode = 'light' | 'dark' | 'system';

const NEXT_MODE: Record<ClientThemeMode, ClientThemeMode> = {
  system: 'light',
  light: 'dark',
  dark: 'system',
};

const MODE_LABEL: Record<ClientThemeMode, string> = {
  light: 'Light mode',
  dark: 'Dark mode',
  system: 'System theme',
};

export function ThemeModeToggle({
  variant = 'segmented',
  persistOnServer = true,
}: {
  variant?: 'icon' | 'segmented';
  persistOnServer?: boolean;
}) {
  const { mode, setMode } = useColorScheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const currentMode: ClientThemeMode =
    mounted && (mode === 'light' || mode === 'dark' || mode === 'system') ? mode : 'system';

  function applyMode(next: ClientThemeMode) {
    setMode(next);
    if (persistOnServer) {
      void setThemeModeAction(next);
    }
  }

  if (variant === 'icon') {
    const next = NEXT_MODE[currentMode];
    const Icon =
      currentMode === 'light'
        ? LightModeRoundedIcon
        : currentMode === 'dark'
          ? DarkModeRoundedIcon
          : SettingsBrightnessRoundedIcon;

    return (
      <Tooltip title={`${MODE_LABEL[currentMode]} (switch to ${MODE_LABEL[next].toLowerCase()})`}>
        <IconButton
          aria-label={`Theme: ${MODE_LABEL[currentMode]}. Switch to ${MODE_LABEL[next]}`}
          onClick={() => applyMode(next)}
          sx={{
            minWidth: 44,
            minHeight: 44,
            color: billoVars.color.text.primary,
            border: `1px solid ${billoVars.color.border.subtle}`,
            bgcolor: billoVars.color.surface.raised,
            '&:hover': {
              bgcolor: billoVars.color.action.hover,
            },
          }}
        >
          <Icon fontSize="small" />
        </IconButton>
      </Tooltip>
    );
  }

  return (
    <ToggleButtonGroup
      exclusive
      value={currentMode}
      onChange={(_e, next: ClientThemeMode | null) => {
        if (next) applyMode(next);
      }}
      aria-label="Theme mode"
      size="small"
      fullWidth
      sx={{
        '& .MuiToggleButton-root': {
          minHeight: 44,
          textTransform: 'none',
          fontWeight: 600,
          fontSize: '0.8125rem',
          gap: 0.75,
          borderColor: billoVars.color.border.default,
          color: billoVars.color.text.secondary,
          '&.Mui-selected': {
            bgcolor: billoVars.color.action.selected,
            color: billoVars.color.secondary.onContainer,
          },
        },
      }}
    >
      <ToggleButton value="light" aria-label="Light mode">
        <LightModeRoundedIcon fontSize="small" />
        <span>Light</span>
      </ToggleButton>
      <ToggleButton value="dark" aria-label="Dark mode">
        <DarkModeRoundedIcon fontSize="small" />
        <span>Dark</span>
      </ToggleButton>
      <ToggleButton value="system" aria-label="System theme">
        <SettingsBrightnessRoundedIcon fontSize="small" />
        <span>Auto</span>
      </ToggleButton>
    </ToggleButtonGroup>
  );
}
