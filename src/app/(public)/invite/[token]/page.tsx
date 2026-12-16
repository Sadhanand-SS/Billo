import { headers } from 'next/headers';
import { getServerSession } from '@/composition/auth';
import { invitationUseCases } from '@/composition/groups';
import { extractClientIp } from '@/domain/auth/client-ip';
import { InvitationLandingCard } from '@/features/groups/ui/InvitationLandingCard';

export const dynamic = 'force-dynamic';

export default async function InviteLandingPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const hdrs = await headers();
  const [session, lookup] = await Promise.all([
    getServerSession(hdrs),
    invitationUseCases.lookupInvitation({
      rawToken: token,
      clientIp: extractClientIp(hdrs),
    }),
  ]);

  return (
    <InvitationLandingCard
      rawToken={token}
      preview={lookup.ok ? lookup.data : null}
      errorMessage={lookup.ok ? null : lookup.message}
      isSignedIn={Boolean(session)}
      signedInUserName={session?.user.name ?? null}
    />
  );
}
