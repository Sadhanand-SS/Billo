import * as React from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { getServerSession, getUserPreferences } from '@/composition/auth';

export const dynamic = 'force-dynamic';

export default async function ProtectedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const hdrs = await headers();
  const session = await getServerSession(hdrs);

  if (!session) {
    redirect('/sign-in');
  }

  const pref = await getUserPreferences(session.user.id);
  const initialThemeMode =
    pref.themeMode === 'LIGHT' ? 'light' : pref.themeMode === 'DARK' ? 'dark' : 'system';

  return (
    <AppShell
      user={{ name: session.user.name, email: session.user.email }}
      initialThemeMode={initialThemeMode}
    >
      {children}
    </AppShell>
  );
}
