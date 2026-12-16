import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { paletteUseCases } from '@/composition/appearance';
import { getServerSession, isConfiguredOwner } from '@/composition/auth';
import { AppearanceSettings } from '@/features/appearance/ui/AppearanceSettings';
import { ProfileSecurityPanel } from '@/features/auth/ui/ProfileSecurityPanel';
import { billoVars } from '@/theme/mui/theme';

export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const session = await getServerSession(await headers());
  if (!session) {
    redirect('/sign-in');
  }

  const [joinedLabel, appearance] = await Promise.all([
    Promise.resolve(
      new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        dateStyle: 'long',
      }).format(session.user.createdAt),
    ),
    paletteUseCases.getAppearanceForUser(session.user.id),
  ]);

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h1" component="h1">
          Profile &amp; security
        </Typography>
        <Typography variant="body2" sx={{ color: billoVars.color.text.secondary, mt: 0.5 }}>
          Manage your account sessions, appearance palette, and security settings.
        </Typography>
      </Box>

      <ProfileSecurityPanel
        user={{ name: session.user.name, email: session.user.email }}
        joinedLabel={joinedLabel}
        isOwner={isConfiguredOwner(session.user.email)}
      />

      <AppearanceSettings
        activePaletteRef={appearance.activePaletteRef}
        customPalettes={appearance.customPalettes}
      />
    </Stack>
  );
}
