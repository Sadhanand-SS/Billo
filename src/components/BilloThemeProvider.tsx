'use client';

import * as React from 'react';
import { AppRouterCacheProvider } from '@mui/material-nextjs/v15-appRouter';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import { billoMuiTheme } from '@/theme/mui/theme';

type BilloThemeRuntimeValue = {
  activePaletteRef: string;
  applyLiveThemeCss: (cssText: string, nextRef: string) => void;
};

const BilloThemeRuntimeContext = React.createContext<BilloThemeRuntimeValue>({
  activePaletteRef: 'builtin:billo',
  applyLiveThemeCss: () => {},
});

export function useBilloThemeRuntime() {
  return React.useContext(BilloThemeRuntimeContext);
}

export function BilloThemeProvider({
  children,
  initialCssText,
  initialActivePaletteRef = 'builtin:billo',
}: {
  children: React.ReactNode;
  initialCssText?: string;
  initialActivePaletteRef?: string;
}) {
  const [activePaletteRef, setActivePaletteRef] = React.useState(initialActivePaletteRef);

  React.useEffect(() => {
    setActivePaletteRef(initialActivePaletteRef);
  }, [initialActivePaletteRef]);

  React.useEffect(() => {
    if (!initialCssText) return;
    const styleEl = document.getElementById('billo-theme-vars');
    if (styleEl && styleEl.textContent !== initialCssText) {
      styleEl.textContent = initialCssText;
    }
  }, [initialCssText]);

  const applyLiveThemeCss = React.useCallback((cssText: string, nextRef: string) => {
    setActivePaletteRef(nextRef);
    const styleEl = document.getElementById('billo-theme-vars');
    if (styleEl) {
      styleEl.textContent = cssText;
    }
  }, []);

  const contextValue = React.useMemo(
    () => ({ activePaletteRef, applyLiveThemeCss }),
    [activePaletteRef, applyLiveThemeCss],
  );

  return (
    <AppRouterCacheProvider options={{ enableCssLayer: true }}>
      <ThemeProvider
        theme={billoMuiTheme}
        defaultMode="system"
        modeStorageKey="billo-mode"
        colorSchemeStorageKey="billo-scheme"
      >
        <CssBaseline enableColorScheme />
        <BilloThemeRuntimeContext.Provider value={contextValue}>
          {children}
        </BilloThemeRuntimeContext.Provider>
      </ThemeProvider>
    </AppRouterCacheProvider>
  );
}
