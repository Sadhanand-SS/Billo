import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getServerSession } from '@/composition/auth';

export default async function HomePage() {
  const session = await getServerSession(await headers());
  if (session) {
    redirect('/dashboard');
  }
  redirect('/sign-in');
}
