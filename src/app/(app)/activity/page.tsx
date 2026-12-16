import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { activityUseCases } from '@/composition/activity';
import { getServerSession } from '@/composition/auth';
import { ActivityFeedView } from '@/features/activity/ui/ActivityFeedView';

export const dynamic = 'force-dynamic';

export default async function ActivityPage() {
  const hdrs = await headers();
  const [session, feedRes] = await Promise.all([
    getServerSession(hdrs),
    activityUseCases.listActivityFeed({ headers: hdrs }),
  ]);

  if (!session) {
    redirect('/sign-in');
  }

  const initialFeed = feedRes.ok
    ? {
        groups: feedRes.data.groups,
        latestAuditId: feedRes.data.latestAuditId,
        items: feedRes.data.items.map((item) => ({
          ...item,
          occurredAt: item.occurredAt.toISOString(),
        })),
      }
    : { groups: [], latestAuditId: '0', items: [] };

  return <ActivityFeedView initialFeed={initialFeed} currentUserId={session.user.id} />;
}
