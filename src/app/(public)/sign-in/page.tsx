import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getServerSession } from '@/composition/auth';
import { SignInForm } from '@/features/auth/ui/SignInForm';

export const dynamic = 'force-dynamic';

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const session = await getServerSession(await headers());
  if (session) {
    redirect('/dashboard');
  }
  const params = await searchParams;
  return <SignInForm nextPath={params.next} />;
}
