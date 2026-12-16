import type { ActionResult } from '@/application/errors';
import type { GroupRoleValue, MemberStatusValue, MembershipSnapshot } from '@/domain/policies/group-policies';

export type GroupSummary = {
  id: string;
  name: string;
  description: string | null;
  createdAt: Date;
  archivedAt: Date | null;
  myRole: GroupRoleValue;
  myStatus: MemberStatusValue;
  activeMemberCount: number;
};

export type GroupMemberDetail = {
  userId: string;
  name: string;
  email: string;
  role: GroupRoleValue;
  status: MemberStatusValue;
  joinedAt: Date;
  leftAt: Date | null;
};

export type InvitationSummary = {
  id: string;
  groupId: string;
  createdBy: string;
  creatorName: string;
  createdAt: Date;
  expiresAt: Date;
  maxUses: number;
  useCount: number;
  revokedAt: Date | null;
  inviteeEmail: string | null;
};

export type GroupDetailRecord = {
  id: string;
  name: string;
  description: string | null;
  createdAt: Date;
  archivedAt: Date | null;
  myMembership: MembershipSnapshot;
  members: GroupMemberDetail[];
  invitations: InvitationSummary[];
};

export type PublicInvitationPreview = {
  id: string;
  groupId: string;
  groupName: string;
  groupArchivedAt: Date | null;
  inviterName: string;
  expiresAt: Date;
  maxUses: number;
  useCount: number;
  revokedAt: Date | null;
};

export interface GroupRepositoryPort {
  createGroup(input: {
    name: string;
    description: string | null;
    actorUserId: string;
    requestId: string;
    now: Date;
  }): Promise<ActionResult<{ id: string; name: string }>>;

  listGroupsForUser(userId: string): Promise<GroupSummary[]>;

  getGroupDetail(groupId: string, actorUserId: string): Promise<GroupDetailRecord | null>;

  updateGroup(input: {
    groupId: string;
    actorUserId: string;
    name: string;
    description: string | null;
    requestId: string;
  }): Promise<ActionResult<{ id: string; name: string; description: string | null }>>;

  archiveGroup(input: {
    groupId: string;
    actorUserId: string;
    requestId: string;
    now: Date;
  }): Promise<ActionResult<{ archivedAt: Date }>>;

  unarchiveGroup(input: {
    groupId: string;
    actorUserId: string;
    requestId: string;
  }): Promise<ActionResult<{ unarchived: true }>>;

  transferOwnership(input: {
    groupId: string;
    actorUserId: string;
    targetUserId: string;
    requestId: string;
  }): Promise<ActionResult<{ newOwnerUserId: string }>>;

  leaveGroup(input: {
    groupId: string;
    actorUserId: string;
    requestId: string;
    now: Date;
  }): Promise<ActionResult<{ left: true }>>;

  removeMember(input: {
    groupId: string;
    actorUserId: string;
    targetUserId: string;
    requestId: string;
    now: Date;
  }): Promise<ActionResult<{ removedUserId: string }>>;
}

export interface InvitationRepositoryPort {
  createInvitation(input: {
    groupId: string;
    actorUserId: string;
    tokenHash: string;
    expiresAt: Date;
    maxUses: number;
    inviteeEmail: string | null;
    requestId: string;
    now: Date;
  }): Promise<ActionResult<{ id: string; expiresAt: Date; maxUses: number }>>;

  revokeInvitation(input: {
    groupId: string;
    invitationId: string;
    actorUserId: string;
    requestId: string;
    now: Date;
  }): Promise<ActionResult<{ revoked: true }>>;

  findByTokenHash(tokenHash: string): Promise<PublicInvitationPreview | null>;

  acceptInvitation(input: {
    tokenHash: string;
    actorUserId: string;
    requestId: string;
    now: Date;
  }): Promise<ActionResult<{ groupId: string; groupName: string }>>;

  declineInvitation(input: {
    tokenHash: string;
    actorUserId: string;
    requestId: string;
    now: Date;
  }): Promise<ActionResult<{ declined: true }>>;
}
