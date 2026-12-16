import type { Prisma } from '@prisma/client';
import { type ActionResult, fail, ok } from '@/application/errors';
import type {
  GroupDetailRecord,
  GroupRepositoryPort,
  GroupSummary,
} from '@/application/ports/groups';
import {
  type MembershipSnapshot,
  canArchiveGroup,
  canLeaveGroup,
  canRemoveMember,
  canUnarchiveGroup,
  canViewGroup,
  requireActiveMember,
} from '@/domain/policies/group-policies';
import { loadLiveGroupNetsInTx } from '@/infrastructure/db/financial-mutation';
import { prisma } from '@/infrastructure/db/prisma';

async function lockGroupRow(
  tx: Prisma.TransactionClient,
  groupId: string,
): Promise<{ id: string; archived_at: Date | null } | null> {
  const rows = await tx.$queryRaw<Array<{ id: string; archived_at: Date | null }>>`
    SELECT id, archived_at
    FROM expense_group
    WHERE id = ${groupId}::uuid
    FOR UPDATE
  `;
  return rows[0] ?? null;
}

function toMembershipSnapshot(row: {
  groupId: string;
  userId: string;
  role: 'OWNER' | 'MEMBER';
  status: 'ACTIVE' | 'LEFT' | 'REMOVED';
}): MembershipSnapshot {
  return {
    groupId: row.groupId,
    userId: row.userId,
    role: row.role,
    status: row.status,
  };
}

export class PrismaGroupRepository implements GroupRepositoryPort {
  async createGroup(input: {
    name: string;
    description: string | null;
    actorUserId: string;
    requestId: string;
    now: Date;
  }): Promise<ActionResult<{ id: string; name: string }>> {
    return prisma.$transaction(async (tx) => {
      const group = await tx.expenseGroup.create({
        data: {
          name: input.name,
          description: input.description,
          createdBy: input.actorUserId,
        },
      });

      await tx.groupMember.create({
        data: {
          groupId: group.id,
          userId: input.actorUserId,
          role: 'OWNER',
          status: 'ACTIVE',
          joinedAt: input.now,
        },
      });

      await tx.auditEvent.create({
        data: {
          groupId: group.id,
          actorUserId: input.actorUserId,
          action: 'GROUP_CREATED',
          entityType: 'GROUP',
          entityId: group.id,
          after: {
            name: group.name,
            description: group.description,
          },
          requestId: input.requestId,
        },
      });

      return ok({ id: group.id, name: group.name });
    });
  }

  async listGroupsForUser(userId: string): Promise<GroupSummary[]> {
    const memberships = await prisma.groupMember.findMany({
      where: { userId },
      include: {
        group: {
          include: {
            _count: {
              select: {
                members: {
                  where: { status: 'ACTIVE' },
                },
              },
            },
          },
        },
      },
      orderBy: [{ group: { updatedAt: 'desc' } }],
    });

    return memberships.map((m) => ({
      id: m.group.id,
      name: m.group.name,
      description: m.group.description,
      createdAt: m.group.createdAt,
      archivedAt: m.group.archivedAt,
      myRole: m.role,
      myStatus: m.status,
      activeMemberCount: m.group._count.members,
    }));
  }

  async getGroupDetail(groupId: string, actorUserId: string): Promise<GroupDetailRecord | null> {
    const myRow = await prisma.groupMember.findUnique({
      where: {
        groupId_userId: { groupId, userId: actorUserId },
      },
    });
    const mySnapshot = myRow ? toMembershipSnapshot(myRow) : null;
    if (!mySnapshot || !canViewGroup(mySnapshot)) {
      return null;
    }

    const group = await prisma.expenseGroup.findUnique({
      where: { id: groupId },
      include: {
        members: {
          include: {
            user: {
              select: { id: true, name: true, email: true },
            },
          },
          orderBy: [{ status: 'asc' }, { role: 'asc' }, { joinedAt: 'asc' }],
        },
      },
    });

    if (!group) {
      return null;
    }

    const invitations =
      mySnapshot.status === 'ACTIVE'
        ? await prisma.invitation.findMany({
            where: { groupId },
            include: {
              creator: {
                select: { id: true, name: true },
              },
            },
            orderBy: { createdAt: 'desc' },
            take: 25,
          })
        : [];

    return {
      id: group.id,
      name: group.name,
      description: group.description,
      createdAt: group.createdAt,
      archivedAt: group.archivedAt,
      myMembership: mySnapshot,
      members: group.members.map((m) => ({
        userId: m.userId,
        name: m.user.name,
        email: m.user.email,
        role: m.role,
        status: m.status,
        joinedAt: m.joinedAt,
        leftAt: m.leftAt,
      })),
      invitations: invitations.map((inv) => ({
        id: inv.id,
        groupId: inv.groupId,
        createdBy: inv.createdBy,
        creatorName: inv.creator.name,
        createdAt: inv.createdAt,
        expiresAt: inv.expiresAt,
        maxUses: inv.maxUses,
        useCount: inv.useCount,
        revokedAt: inv.revokedAt,
        inviteeEmail: inv.inviteeEmail,
      })),
    };
  }

  async updateGroup(input: {
    groupId: string;
    actorUserId: string;
    name: string;
    description: string | null;
    requestId: string;
  }): Promise<ActionResult<{ id: string; name: string; description: string | null }>> {
    return prisma.$transaction(async (tx) => {
      const locked = await lockGroupRow(tx, input.groupId);
      if (!locked) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const actorRow = await tx.groupMember.findUnique({
        where: { groupId_userId: { groupId: input.groupId, userId: input.actorUserId } },
      });
      const activeCheck = requireActiveMember(actorRow ? toMembershipSnapshot(actorRow) : null);
      if (!activeCheck.allowed) {
        return fail(activeCheck.code, activeCheck.message);
      }
      if (activeCheck.membership.role !== 'OWNER') {
        return fail('FORBIDDEN', 'Only the group owner can edit group details.');
      }
      if (locked.archived_at !== null) {
        return fail('GROUP_ARCHIVED', 'Archived groups are read-only.');
      }

      const beforeGroup = await tx.expenseGroup.findUniqueOrThrow({
        where: { id: input.groupId },
      });

      const updated = await tx.expenseGroup.update({
        where: { id: input.groupId },
        data: {
          name: input.name,
          description: input.description,
        },
      });

      await tx.auditEvent.create({
        data: {
          groupId: input.groupId,
          actorUserId: input.actorUserId,
          action: 'GROUP_UPDATED',
          entityType: 'GROUP',
          entityId: input.groupId,
          before: {
            name: beforeGroup.name,
            description: beforeGroup.description,
          },
          after: {
            name: updated.name,
            description: updated.description,
          },
          requestId: input.requestId,
        },
      });

      return ok({ id: updated.id, name: updated.name, description: updated.description });
    });
  }

  async archiveGroup(input: {
    groupId: string;
    actorUserId: string;
    requestId: string;
    now: Date;
  }): Promise<ActionResult<{ archivedAt: Date }>> {
    return prisma.$transaction(async (tx) => {
      const locked = await lockGroupRow(tx, input.groupId);
      if (!locked) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const actorRow = await tx.groupMember.findUnique({
        where: { groupId_userId: { groupId: input.groupId, userId: input.actorUserId } },
      });
      const actorSnapshot = actorRow ? toMembershipSnapshot(actorRow) : null;

      const nets = await loadLiveGroupNetsInTx(tx, input.groupId);
      const decision = canArchiveGroup(
        actorSnapshot,
        locked.archived_at !== null,
        [...nets.values()],
      );
      if (!decision.allowed) {
        return fail(decision.code, decision.message);
      }

      const updated = await tx.expenseGroup.update({
        where: { id: input.groupId },
        data: { archivedAt: input.now },
      });

      await tx.auditEvent.create({
        data: {
          groupId: input.groupId,
          actorUserId: input.actorUserId,
          action: 'GROUP_ARCHIVED',
          entityType: 'GROUP',
          entityId: input.groupId,
          before: { archivedAt: null },
          after: { archivedAt: input.now.toISOString() },
          requestId: input.requestId,
        },
      });

      return ok({ archivedAt: updated.archivedAt ?? input.now });
    });
  }

  async unarchiveGroup(input: {
    groupId: string;
    actorUserId: string;
    requestId: string;
  }): Promise<ActionResult<{ unarchived: true }>> {
    return prisma.$transaction(async (tx) => {
      const locked = await lockGroupRow(tx, input.groupId);
      if (!locked) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const actorRow = await tx.groupMember.findUnique({
        where: { groupId_userId: { groupId: input.groupId, userId: input.actorUserId } },
      });
      const actorSnapshot = actorRow ? toMembershipSnapshot(actorRow) : null;
      const decision = canUnarchiveGroup(actorSnapshot, locked.archived_at !== null);
      if (!decision.allowed) {
        return fail(decision.code, decision.message);
      }

      await tx.expenseGroup.update({
        where: { id: input.groupId },
        data: { archivedAt: null },
      });

      await tx.auditEvent.create({
        data: {
          groupId: input.groupId,
          actorUserId: input.actorUserId,
          action: 'GROUP_UNARCHIVED',
          entityType: 'GROUP',
          entityId: input.groupId,
          before: { archivedAt: locked.archived_at?.toISOString() ?? null },
          after: { archivedAt: null },
          requestId: input.requestId,
        },
      });

      return ok({ unarchived: true });
    });
  }

  async transferOwnership(input: {
    groupId: string;
    actorUserId: string;
    targetUserId: string;
    requestId: string;
  }): Promise<ActionResult<{ newOwnerUserId: string }>> {
    return prisma.$transaction(async (tx) => {
      const locked = await lockGroupRow(tx, input.groupId);
      if (!locked) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const actorRow = await tx.groupMember.findUnique({
        where: { groupId_userId: { groupId: input.groupId, userId: input.actorUserId } },
      });
      const activeCheck = requireActiveMember(actorRow ? toMembershipSnapshot(actorRow) : null);
      if (!activeCheck.allowed) {
        return fail(activeCheck.code, activeCheck.message);
      }
      if (activeCheck.membership.role !== 'OWNER') {
        return fail('FORBIDDEN', 'Only the group owner can transfer ownership.');
      }
      if (locked.archived_at !== null) {
        return fail('GROUP_ARCHIVED', 'Archived groups are read-only.');
      }
      if (input.targetUserId === input.actorUserId) {
        return fail('VALIDATION_FAILED', 'Select another active member to transfer ownership to.');
      }

      const targetRow = await tx.groupMember.findUnique({
        where: { groupId_userId: { groupId: input.groupId, userId: input.targetUserId } },
      });
      if (!targetRow || targetRow.status !== 'ACTIVE') {
        return fail('MEMBER_NOT_ACTIVE', 'Ownership can only be transferred to an active member.');
      }

      // Demote current owner first so partial unique index (role='OWNER' AND status='ACTIVE') stays satisfied.
      await tx.groupMember.update({
        where: { groupId_userId: { groupId: input.groupId, userId: input.actorUserId } },
        data: { role: 'MEMBER' },
      });
      await tx.groupMember.update({
        where: { groupId_userId: { groupId: input.groupId, userId: input.targetUserId } },
        data: { role: 'OWNER' },
      });

      await tx.auditEvent.create({
        data: {
          groupId: input.groupId,
          actorUserId: input.actorUserId,
          action: 'OWNERSHIP_TRANSFERRED',
          entityType: 'MEMBER',
          entityId: input.targetUserId,
          before: { ownerUserId: input.actorUserId },
          after: { ownerUserId: input.targetUserId },
          requestId: input.requestId,
        },
      });

      return ok({ newOwnerUserId: input.targetUserId });
    });
  }

  async leaveGroup(input: {
    groupId: string;
    actorUserId: string;
    requestId: string;
    now: Date;
  }): Promise<ActionResult<{ left: true }>> {
    return prisma.$transaction(async (tx) => {
      const locked = await lockGroupRow(tx, input.groupId);
      if (!locked) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const actorRow = await tx.groupMember.findUnique({
        where: { groupId_userId: { groupId: input.groupId, userId: input.actorUserId } },
      });
      const actorSnapshot = actorRow ? toMembershipSnapshot(actorRow) : null;
      if (locked.archived_at !== null) {
        if (!actorSnapshot || actorSnapshot.status !== 'ACTIVE') {
          return fail('NOT_A_MEMBER', "This group isn't available to you.");
        }
        return fail('GROUP_ARCHIVED', 'Archived groups are read-only.');
      }

      const nets = await loadLiveGroupNetsInTx(tx, input.groupId);
      const actorNet = nets.get(input.actorUserId) ?? 0;
      const decision = canLeaveGroup(actorSnapshot, actorNet);
      if (!decision.allowed) {
        return fail(decision.code, decision.message);
      }

      await tx.groupMember.update({
        where: { groupId_userId: { groupId: input.groupId, userId: input.actorUserId } },
        data: {
          status: 'LEFT',
          leftAt: input.now,
        },
      });

      // RC-21: revoke any open invitation created by the departing member inside the group lock
      await tx.invitation.updateMany({
        where: { groupId: input.groupId, createdBy: input.actorUserId, revokedAt: null },
        data: { revokedAt: input.now, revokedBy: input.actorUserId },
      });

      await tx.auditEvent.create({
        data: {
          groupId: input.groupId,
          actorUserId: input.actorUserId,
          action: 'MEMBER_LEFT',
          entityType: 'MEMBER',
          entityId: input.actorUserId,
          before: { status: 'ACTIVE' },
          after: { status: 'LEFT' },
          requestId: input.requestId,
        },
      });

      return ok({ left: true });
    });
  }

  async removeMember(input: {
    groupId: string;
    actorUserId: string;
    targetUserId: string;
    requestId: string;
    now: Date;
  }): Promise<ActionResult<{ removedUserId: string }>> {
    return prisma.$transaction(async (tx) => {
      const locked = await lockGroupRow(tx, input.groupId);
      if (!locked) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const actorRow = await tx.groupMember.findUnique({
        where: { groupId_userId: { groupId: input.groupId, userId: input.actorUserId } },
      });
      const targetRow = await tx.groupMember.findUnique({
        where: { groupId_userId: { groupId: input.groupId, userId: input.targetUserId } },
      });

      const actorSnapshot = actorRow ? toMembershipSnapshot(actorRow) : null;
      if (locked.archived_at !== null) {
        if (!actorSnapshot || actorSnapshot.status !== 'ACTIVE') {
          return fail('NOT_A_MEMBER', "This group isn't available to you.");
        }
        return fail('GROUP_ARCHIVED', 'Archived groups are read-only.');
      }

      const targetSnapshot = targetRow ? toMembershipSnapshot(targetRow) : null;
      const nets = await loadLiveGroupNetsInTx(tx, input.groupId);
      const targetNet = nets.get(input.targetUserId) ?? 0;
      const decision = canRemoveMember(actorSnapshot, targetSnapshot, targetNet);
      if (!decision.allowed) {
        return fail(decision.code, decision.message);
      }

      await tx.groupMember.update({
        where: { groupId_userId: { groupId: input.groupId, userId: input.targetUserId } },
        data: {
          status: 'REMOVED',
          leftAt: input.now,
          removedBy: input.actorUserId,
        },
      });

      // RC-21: revoke open invitations created by the removed member so they cannot self-rejoin via old links
      await tx.invitation.updateMany({
        where: { groupId: input.groupId, createdBy: input.targetUserId, revokedAt: null },
        data: { revokedAt: input.now, revokedBy: input.actorUserId },
      });

      await tx.auditEvent.create({
        data: {
          groupId: input.groupId,
          actorUserId: input.actorUserId,
          action: 'MEMBER_REMOVED',
          entityType: 'MEMBER',
          entityId: input.targetUserId,
          before: { status: 'ACTIVE' },
          after: { status: 'REMOVED', removedBy: input.actorUserId },
          requestId: input.requestId,
        },
      });

      return ok({ removedUserId: input.targetUserId });
    });
  }
}
