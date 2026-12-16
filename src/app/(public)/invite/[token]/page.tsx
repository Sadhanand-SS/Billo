import { headers } from 'next/headers';
import { getServerSession } from '@/composition/auth';
import { invitationUseCases } from '@/composition/groups';
import { InvitationLandingCard } from '@/features/groups/ui/InvitationLandingCard';

export const dynamic = 'force-dynamic';

function extractClientIp(hdrs: Headers): string {
  const forwarded = hdrs.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return hdrs.get('x-real-ip')?.trim() || '127.0.0.1';
}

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
