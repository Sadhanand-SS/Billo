import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getServerSession } from '@/composition/auth';
import { safeNextPath } from '@/domain/auth/safe-next-path';
import { SignInForm } from '@/features/auth/ui/SignInForm';

export const dynamic = 'force-dynamic';

export default async function SignInPage({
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
  return <SignInForm nextPath={safeNext} />;
}
