import type { ActionResult } from '@/application/errors';

export type ActivityAuditAction =
  | 'GROUP_CREATED'
  | 'GROUP_UPDATED'
  | 'GROUP_ARCHIVED'
  | 'GROUP_UNARCHIVED'
  | 'INVITATION_CREATED'
  | 'INVITATION_REVOKED'
  | 'MEMBER_JOINED'
  | 'INVITATION_DECLINED'
  | 'MEMBER_LEFT'
  | 'MEMBER_REMOVED'
  | 'OWNERSHIP_TRANSFERRED'
  | 'EXPENSE_CREATED'
  | 'EXPENSE_UPDATED'
  | 'EXPENSE_DELETED'
  | 'EXPENSES_ARCHIVED'
  | 'EXPENSES_RESTORED'
  | 'SETTLEMENT_CREATED'
  | 'SETTLEMENT_VOIDED';

export type ActivityEntityType =
  | 'GROUP'
  | 'MEMBER'
  | 'INVITATION'
  | 'EXPENSE'
  | 'SETTLEMENT';

export type ActivityFeedItem = {
  id: string;
  groupId: string | null;
  groupName: string | null;
  actorUserId: string;
  actorName: string;
  occurredAt: Date;
  action: ActivityAuditAction;
  entityType: ActivityEntityType;
  entityId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  netDelta: Record<string, number>;
  memberNames: Record<string, string>;
};

export type ActivityFeedGroupOption = {
  id: string;
  name: string;
};

export type ActivityFeedResult = {
  items: ActivityFeedItem[];
  groups: ActivityFeedGroupOption[];
  latestAuditId: string;
};

export interface ActivityRepositoryPort {
  listActivityFeed(input: {
    actorUserId: string;
    groupId?: string;
    limit?: number;
  }): Promise<ActionResult<ActivityFeedResult>>;
}
