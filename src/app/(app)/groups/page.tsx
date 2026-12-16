import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { groupUseCases } from '@/composition/groups';
import { GroupsListView } from '@/features/groups/ui/GroupsListView';

export const dynamic = 'force-dynamic';

export default async function GroupsPage() {
  const res = await groupUseCases.listMyGroups(await headers());
  if (!res.ok) {
    redirect('/sign-in');
  }

  const serialized = res.data.map((g) => ({
    id: g.id,
    name: g.name,
    description: g.description,
    archivedAt: g.archivedAt ? g.archivedAt.toISOString() : null,
    myRole: g.myRole,
    myStatus: g.myStatus,
    activeMemberCount: g.activeMemberCount,
  }));

  return <GroupsListView groups={serialized} />;
}
