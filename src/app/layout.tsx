import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Inter } from 'next/font/google';
import { headers } from 'next/headers';
import InitColorSchemeScript from '@mui/material/InitColorSchemeScript';
import { BilloThemeProvider } from '@/components/BilloThemeProvider';
import { paletteUseCases } from '@/composition/appearance';
import { getServerSession } from '@/composition/auth';
import {
  defaultPaletteRef,
  getDefaultThemeCss,
  resolveThemeBundle,
} from '@/theme/runtime';

const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-bricolage',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Billo — Shared expenses for friends',
  description: 'Private expense sharing in INR with fair splits, clear balances, and simple settlements.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const hdrs = await headers();
  let themeCss = getDefaultThemeCss();
  let activePaletteRef = defaultPaletteRef();

  try {
    const session = await getServerSession(hdrs);
    if (session) {
      const appearance = await paletteUseCases.getAppearanceForUser(session.user.id);
      const bundle = resolveThemeBundle(appearance.activePaletteRef, appearance.customPalettes);
      themeCss = bundle.cssText;
      activePaletteRef = bundle.activeRef;
    }
  } catch {
    // Fall back safely to default generated Billo palette if DB/session is unavailable.
  }

  return (
    <html
      lang="en"
      className={`${bricolage.variable} ${inter.variable}`}
      suppressHydrationWarning
    >
      <head>
        <style id="billo-theme-vars" dangerouslySetInnerHTML={{ __html: themeCss }} />
      </head>
      <body style={{ margin: 0 }}>
        <InitColorSchemeScript
          attribute="data-billo-scheme"
          defaultMode="system"
          modeStorageKey="billo-mode"
          colorSchemeStorageKey="billo-scheme"
        />
        <BilloThemeProvider
          initialCssText={themeCss}
          initialActivePaletteRef={activePaletteRef}
        >
          {children}
        </BilloThemeProvider>
      </body>
    </html>
  );
}
