import type { ActionResult } from '@/application/errors';
import type { GroupRoleValue, MemberStatusValue } from '@/domain/policies/group-policies';

export type GroupLedgerMemberRow = {
  userId: string;
  name: string;
  status: MemberStatusValue;
  paidPaise: number;
  sharePaise: number;
  netPaise: number;
};

export type GroupLedgerSuggestionRow = {
  fromUserId: string;
  fromName: string;
  toUserId: string;
  toName: string;
  amountPaise: number;
};

export type GroupLedgerPairRow = {
  debtorUserId: string;
  debtorName: string;
  creditorUserId: string;
  creditorName: string;
  amountPaise: number;
};

export type GroupLedgerView = {
  totalSpendingPaise: number;
  members: GroupLedgerMemberRow[];
  suggestions: GroupLedgerSuggestionRow[];
  pairs: GroupLedgerPairRow[];
  latestAuditEventId: string;
};

export type DashboardGroupPosition = {
  id: string;
  name: string;
  description: string | null;
  archivedAt: Date | null;
  myRole: GroupRoleValue;
  myStatus: MemberStatusValue;
  activeMemberCount: number;
  myPaidPaise: number;
  mySharePaise: number;
  myNetPaise: number;
};

export type DashboardPositionSummary = {
  totalPaidPaise: number;
  totalSharePaise: number;
  totalOwedToMePaise: number;
  totalIOwePaise: number;
  netPositionPaise: number;
  latestAuditEventId: string;
  groups: DashboardGroupPosition[];
};

export interface LedgerRepositoryPort {
  getGroupLedger(groupId: string, actorUserId: string): Promise<ActionResult<GroupLedgerView>>;
  getLatestGroupAuditId(
    groupId: string,
    actorUserId: string,
  ): Promise<ActionResult<{ latestAuditId: string }>>;
  getLatestUserAuditId(actorUserId: string): Promise<{ latestAuditId: string }>;
  getDashboardPosition(actorUserId: string): Promise<DashboardPositionSummary>;
}
