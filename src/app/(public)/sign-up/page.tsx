import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getServerSession, getSignUpPageGate } from '@/composition/auth';
import { extractClientIp } from '@/domain/auth/client-ip';
import { safeNextPath } from '@/domain/auth/safe-next-path';
import { SignUpForm } from '@/features/auth/ui/SignUpForm';

export const dynamic = 'force-dynamic';

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const safeNext = safeNextPath(params.next);
  const hdrs = await headers();
  const session = await getServerSession(hdrs);
  if (session) {
    redirect(safeNext);
  }
  const gate = await getSignUpPageGate(safeNext, extractClientIp(hdrs));
  return (
    <SignUpForm
      nextPath={safeNext}
      registrationMode={gate.mode}
      inviteToken={gate.inviteToken}
      rateLimited={gate.rateLimited}
    />
  );
}
