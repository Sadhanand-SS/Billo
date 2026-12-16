import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getServerSession, getSignUpPageGate } from '@/composition/auth';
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
  const session = await getServerSession(await headers());
  if (session) {
    redirect(safeNext);
  }
  const gate = await getSignUpPageGate(safeNext);
  return (
    <SignUpForm
      nextPath={safeNext}
      registrationMode={gate.mode}
      inviteToken={gate.inviteToken}
    />
  );
}
