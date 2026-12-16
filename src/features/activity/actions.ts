'use server';

import { headers } from 'next/headers';
import { type ActionResult, fail, ok } from '@/application/errors';
import type {
  ActivityAuditAction,
  ActivityEntityType,
  ActivityFeedGroupOption,
} from '@/application/ports/activity';
import { activityUseCases } from '@/composition/activity';

export type SerializedActivityItem = {
  id: string;
  groupId: string | null;
  groupName: string | null;
  actorUserId: string;
  actorName: string;
  occurredAt: string;
  action: ActivityAuditAction;
  entityType: ActivityEntityType;
  entityId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  netDelta: Record<string, number>;
  memberNames: Record<string, string>;
};

export type SerializedActivityFeed = {
  items: SerializedActivityItem[];
  groups: ActivityFeedGroupOption[];
  latestAuditId: string;
};

export async function listActivityFeedAction(
  groupId?: string,
): Promise<ActionResult<SerializedActivityFeed>> {
  try {
    const res = await activityUseCases.listActivityFeed({
      groupId,
      headers: await headers(),
    });
    if (!res.ok) {
      return res;
    }
    return ok({
      groups: res.data.groups,
      latestAuditId: res.data.latestAuditId,
      items: res.data.items.map((item) => ({
        ...item,
        occurredAt: item.occurredAt.toISOString(),
      })),
    });
  } catch {
    return fail('INTERNAL', 'Could not load activity right now.');
  }
}
