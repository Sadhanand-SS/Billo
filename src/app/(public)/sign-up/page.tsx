import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getServerSession } from '@/composition/auth';
import { SignUpForm } from '@/features/auth/ui/SignUpForm';

export const dynamic = 'force-dynamic';

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const session = await getServerSession(await headers());
  if (session) {
    redirect('/dashboard');
  }
  const params = await searchParams;
  return <SignUpForm nextPath={params.next} />;
}
