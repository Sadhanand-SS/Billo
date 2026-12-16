import { createTheme } from '@mui/material/styles';
import { BILLO_STATIC_TOKENS } from '../palettes/static-billo';
import { createBilloVarRefs } from '../tokens/css-vars';
import type { ThemeTokens } from '../tokens/types';

export const billoVars: ThemeTokens = createBilloVarRefs(BILLO_STATIC_TOKENS.light);

export const billoGlassSurfaceSx = {
  backgroundColor: billoVars.color.glass.fill,
  backdropFilter: `blur(${billoVars.effect.glass.blur}) saturate(185%)`,
  WebkitBackdropFilter: `blur(${billoVars.effect.glass.blur}) saturate(185%)`,
  border: `1px solid ${billoVars.color.glass.border}`,
  boxShadow: `inset 0 1px 0 ${billoVars.color.glass.highlight}, ${billoVars.shadow[2]}`,
  '@media (prefers-reduced-transparency: reduce)': {
    backdropFilter: 'none',
    WebkitBackdropFilter: 'none',
    backgroundColor: billoVars.color.surface.raised,
  },
} as const;

export const billoGlassCardSx = {
  backgroundColor: `color-mix(in srgb, ${billoVars.color.surface.raised} 76%, transparent)`,
  backdropFilter: `blur(${billoVars.effect.glass.blur}) saturate(165%)`,
  WebkitBackdropFilter: `blur(${billoVars.effect.glass.blur}) saturate(165%)`,
  border: `1px solid ${billoVars.color.glass.border}`,
  boxShadow: `inset 0 1px 0 ${billoVars.color.glass.highlight}, ${billoVars.shadow[1]}`,
  '@media (prefers-reduced-transparency: reduce)': {
    backdropFilter: 'none',
    WebkitBackdropFilter: 'none',
    backgroundColor: billoVars.color.surface.raised,
  },
} as const;

export const billoGlassInsetSx = {
  backgroundColor: `color-mix(in srgb, ${billoVars.color.surface.raised} 34%, transparent)`,
  border: `1px solid ${billoVars.color.glass.border}`,
  boxShadow: `inset 0 1px 0 ${billoVars.color.glass.highlight}`,
  '@media (prefers-reduced-transparency: reduce)': {
    backgroundColor: billoVars.color.surface.sunken,
  },
} as const;

declare module '@mui/material/styles' {
  interface Theme {
    billo: ThemeTokens;
  }
  interface ThemeOptions {
    billo?: ThemeTokens;
  }
  interface ThemeVars {
    billo: ThemeTokens;
  }
}

export const billoMuiTheme = createTheme({
  cssVariables: {
    colorSchemeSelector: 'data-billo-scheme',
  },
  billo: billoVars,
  colorSchemes: {
    light: {
      palette: {
        mode: 'light',
        primary: {
          main: BILLO_STATIC_TOKENS.light.color.primary.main,
          contrastText: BILLO_STATIC_TOKENS.light.color.primary.on,
        },
        secondary: {
          main: BILLO_STATIC_TOKENS.light.color.secondary.main,
          contrastText: BILLO_STATIC_TOKENS.light.color.secondary.on,
        },
        error: {
          main: BILLO_STATIC_TOKENS.light.color.status.error.main,
          contrastText: BILLO_STATIC_TOKENS.light.color.status.error.on,
        },
        warning: {
          main: BILLO_STATIC_TOKENS.light.color.status.warning.main,
          contrastText: BILLO_STATIC_TOKENS.light.color.status.warning.on,
        },
        info: {
          main: BILLO_STATIC_TOKENS.light.color.status.info.main,
          contrastText: BILLO_STATIC_TOKENS.light.color.status.info.on,
        },
        success: {
          main: BILLO_STATIC_TOKENS.light.color.status.success.main,
          contrastText: BILLO_STATIC_TOKENS.light.color.status.success.on,
        },
        background: {
          default: BILLO_STATIC_TOKENS.light.color.surface.base,
          paper: BILLO_STATIC_TOKENS.light.color.surface.raised,
        },
        text: {
          primary: BILLO_STATIC_TOKENS.light.color.text.primary,
          secondary: BILLO_STATIC_TOKENS.light.color.text.secondary,
        },
        divider: BILLO_STATIC_TOKENS.light.color.border.subtle,
      },
    },
    dark: {
      palette: {
        mode: 'dark',
        primary: {
          main: BILLO_STATIC_TOKENS.dark.color.primary.main,
          contrastText: BILLO_STATIC_TOKENS.dark.color.primary.on,
        },
        secondary: {
          main: BILLO_STATIC_TOKENS.dark.color.secondary.main,
          contrastText: BILLO_STATIC_TOKENS.dark.color.secondary.on,
        },
        error: {
          main: BILLO_STATIC_TOKENS.dark.color.status.error.main,
          contrastText: BILLO_STATIC_TOKENS.dark.color.status.error.on,
        },
        warning: {
          main: BILLO_STATIC_TOKENS.dark.color.status.warning.main,
          contrastText: BILLO_STATIC_TOKENS.dark.color.status.warning.on,
        },
        info: {
          main: BILLO_STATIC_TOKENS.dark.color.status.info.main,
          contrastText: BILLO_STATIC_TOKENS.dark.color.status.info.on,
        },
        success: {
          main: BILLO_STATIC_TOKENS.dark.color.status.success.main,
          contrastText: BILLO_STATIC_TOKENS.dark.color.status.success.on,
        },
        background: {
          default: BILLO_STATIC_TOKENS.dark.color.surface.base,
          paper: BILLO_STATIC_TOKENS.dark.color.surface.raised,
        },
        text: {
          primary: BILLO_STATIC_TOKENS.dark.color.text.primary,
          secondary: BILLO_STATIC_TOKENS.dark.color.text.secondary,
        },
        divider: BILLO_STATIC_TOKENS.dark.color.border.subtle,
      },
    },
  },
  typography: {
    fontFamily: 'var(--font-inter), system-ui, -apple-system, sans-serif',
    h1: {
      fontFamily: 'var(--font-bricolage), var(--font-inter), sans-serif',
      fontSize: '1.5rem',
      lineHeight: 1.33,
      fontWeight: 700,
    },
    h2: {
      fontFamily: 'var(--font-bricolage), var(--font-inter), sans-serif',
      fontSize: '1.25rem',
      lineHeight: 1.4,
      fontWeight: 600,
    },
    body1: {
      fontSize: '1rem',
      lineHeight: 1.5,
    },
    body2: {
      fontSize: '0.875rem',
      lineHeight: 1.43,
    },
    caption: {
      fontSize: '0.75rem',
      lineHeight: 1.33,
    },
  },
  shape: {
    borderRadius: 8,
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          backgroundColor: billoVars.color.surface.base,
          backgroundImage: billoVars.gradient.background,
          backgroundAttachment: 'fixed',
          color: billoVars.color.text.primary,
          minHeight: '100dvh',
        },
        '*:focus-visible': {
          outline: `2px solid ${billoVars.color.action.focusRing}`,
          outlineOffset: 2,
        },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          '@media (pointer: coarse)': {
            minWidth: 44,
            minHeight: 44,
          },
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          borderRadius: 10,
          minHeight: 44,
        },
        containedPrimary: {
          backgroundColor: billoVars.color.primary.main,
          color: billoVars.color.primary.on,
          '&:hover': {
            backgroundColor: billoVars.color.primary.main,
            filter: 'brightness(0.94)',
          },
        },
        outlinedPrimary: {
          borderColor: billoVars.color.border.default,
          color: billoVars.color.primary.main,
          '&:hover': {
            borderColor: billoVars.color.primary.main,
            backgroundColor: billoVars.color.action.hover,
          },
        },
        textPrimary: {
          color: billoVars.color.primary.main,
          '&:hover': {
            backgroundColor: billoVars.color.action.hover,
          },
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 10,
          '& .MuiOutlinedInput-notchedOutline': {
            borderColor: billoVars.color.border.default,
          },
          '&:hover .MuiOutlinedInput-notchedOutline': {
            borderColor: billoVars.color.border.strong,
          },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
            borderColor: billoVars.color.primary.main,
          },
        },
      },
    },
    MuiInputLabel: {
      styleOverrides: {
        root: {
          color: billoVars.color.text.secondary,
          '&.Mui-focused': {
            color: billoVars.color.primary.main,
          },
        },
      },
    },
    MuiToggleButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          borderColor: billoVars.color.border.default,
          color: billoVars.color.text.secondary,
          '&.Mui-selected': {
            backgroundColor: billoVars.color.primary.container,
            color: billoVars.color.primary.onContainer,
            borderColor: billoVars.color.primary.main,
            '&:hover': {
              backgroundColor: billoVars.color.primary.container,
              filter: 'brightness(0.97)',
            },
          },
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundColor: billoVars.color.surface.raised,
          color: billoVars.color.text.primary,
          borderColor: billoVars.color.border.subtle,
          backgroundImage: 'none',
        },
        rounded: {
          borderRadius: 16,
        },
      },
    },
    MuiBackdrop: {
      styleOverrides: {
        root: {
          '&:not(.MuiBackdrop-invisible)': {
            backgroundColor: billoVars.color.overlay.scrim,
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
            '@media (prefers-reduced-transparency: reduce)': {
              backdropFilter: 'none',
              WebkitBackdropFilter: 'none',
            },
          },
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: 24,
          overflow: 'hidden',
          backgroundColor: billoVars.color.surface.overlay,
          color: billoVars.color.text.primary,
          border: `1px solid ${billoVars.color.border.subtle}`,
          boxShadow: billoVars.shadow[3],
        },
      },
    },
    MuiMenu: {
      styleOverrides: {
        paper: {
          borderRadius: 14,
          backgroundColor: `color-mix(in srgb, ${billoVars.color.surface.overlay} 92%, transparent)`,
          backdropFilter: `blur(${billoVars.effect.glass.blur}) saturate(165%)`,
          WebkitBackdropFilter: `blur(${billoVars.effect.glass.blur}) saturate(165%)`,
          border: `1px solid ${billoVars.color.border.default}`,
          boxShadow: billoVars.shadow[2],
          '@media (prefers-reduced-transparency: reduce)': {
            backdropFilter: 'none',
            WebkitBackdropFilter: 'none',
            backgroundColor: billoVars.color.surface.overlay,
          },
        },
      },
    },
    MuiTooltip: {
      styleOverrides: {
        tooltip: {
          backgroundColor: billoVars.color.surface.inverse,
          color: billoVars.color.text.inverse,
          fontSize: '0.75rem',
          fontWeight: 500,
        },
        arrow: {
          color: billoVars.color.surface.inverse,
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          '&.Mui-selected': {
            color: billoVars.color.primary.main,
          },
        },
      },
    },
    MuiTabs: {
      styleOverrides: {
        indicator: {
          backgroundColor: billoVars.color.primary.main,
        },
      },
    },
    MuiSwitch: {
      styleOverrides: {
        switchBase: {
          '&.Mui-checked': {
            color: billoVars.color.primary.main,
            '& + .MuiSwitch-track': {
              backgroundColor: billoVars.color.primary.main,
            },
          },
        },
      },
    },
  },
});
