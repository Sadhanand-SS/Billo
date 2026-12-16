import { type ActionResult, fail, ok } from '@/application/errors';
import type {
  InvitationRepositoryPort,
  PublicInvitationPreview,
} from '@/application/ports/groups';
import {
  deriveInvitationState,
  validateAcceptInvitation,
} from '@/domain/invitations/invitation-state';
import {
  type MembershipSnapshot,
  canRevokeInvitation,
  requireActiveMember,
} from '@/domain/policies/group-policies';
import { inviteReservationRange } from '@/infrastructure/auth/registration-gate';
import { prisma } from '@/infrastructure/db/prisma';

function toSnapshot(row: {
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

export class PrismaInvitationRepository implements InvitationRepositoryPort {
  async createInvitation(input: {
    groupId: string;
    actorUserId: string;
    tokenHash: string;
    expiresAt: Date;
    maxUses: number;
    inviteeEmail: string | null;
    requestId: string;
    now: Date;
  }): Promise<ActionResult<{ id: string; expiresAt: Date; maxUses: number }>> {
    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; archived_at: Date | null }>>`
        SELECT id, archived_at
        FROM expense_group
        WHERE id = ${input.groupId}::uuid
        FOR UPDATE
      `;
      const group = locked[0];
      if (!group) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const memberRow = await tx.groupMember.findUnique({
        where: { groupId_userId: { groupId: input.groupId, userId: input.actorUserId } },
      });
      const activeCheck = requireActiveMember(memberRow ? toSnapshot(memberRow) : null);
      if (!activeCheck.allowed) {
        return fail(activeCheck.code, activeCheck.message);
      }
      if (group.archived_at !== null) {
        return fail('GROUP_ARCHIVED', 'Archived groups cannot issue new invitations.');
      }

      const invitation = await tx.invitation.create({
        data: {
          groupId: input.groupId,
          tokenHash: input.tokenHash,
          createdBy: input.actorUserId,
          createdAt: input.now,
          expiresAt: input.expiresAt,
          maxUses: input.maxUses,
          inviteeEmail: input.inviteeEmail,
        },
      });

      await tx.auditEvent.create({
        data: {
          groupId: input.groupId,
          actorUserId: input.actorUserId,
          action: 'INVITATION_CREATED',
          entityType: 'INVITATION',
          entityId: invitation.id,
          after: {
            maxUses: invitation.maxUses,
            expiresAt: invitation.expiresAt.toISOString(),
          },
          requestId: input.requestId,
        },
      });

      return ok({
        id: invitation.id,
        expiresAt: invitation.expiresAt,
        maxUses: invitation.maxUses,
      });
    });
  }

  async revokeInvitation(input: {
    groupId: string;
    invitationId: string;
    actorUserId: string;
    requestId: string;
    now: Date;
  }): Promise<ActionResult<{ revoked: true }>> {
    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; archived_at: Date | null }>>`
        SELECT id, archived_at
        FROM expense_group
        WHERE id = ${input.groupId}::uuid
        FOR UPDATE
      `;
      const group = locked[0];
      if (!group) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const memberRow = await tx.groupMember.findUnique({
        where: { groupId_userId: { groupId: input.groupId, userId: input.actorUserId } },
      });
      const actorSnapshot = memberRow ? toSnapshot(memberRow) : null;
      const activeCheck = requireActiveMember(actorSnapshot);
      if (!activeCheck.allowed) {
        return fail(activeCheck.code, activeCheck.message);
      }
      if (group.archived_at !== null) {
        return fail('GROUP_ARCHIVED', 'Archived groups are read-only.');
      }

      const invitation = await tx.invitation.findFirst({
        where: { id: input.invitationId, groupId: input.groupId },
      });
      if (!invitation) {
        return fail('INVITATION_INVALID', 'Invitation not found.');
      }

      const decision = canRevokeInvitation(actorSnapshot, invitation.createdBy);
      if (!decision.allowed) {
        return fail(decision.code, decision.message);
      }
      if (invitation.revokedAt !== null) {
        return fail('VALIDATION_FAILED', 'This invitation was already revoked.');
      }

      await tx.invitation.update({
        where: { id: invitation.id },
        data: {
          revokedAt: input.now,
          revokedBy: input.actorUserId,
        },
      });

      const { prefix, upperBound } = inviteReservationRange(invitation.id);
      await tx.$executeRaw`
        DELETE FROM billo_rate_limit
        WHERE "key" >= ${prefix} AND "key" < ${upperBound}
      `;

      await tx.auditEvent.create({
        data: {
          groupId: input.groupId,
          actorUserId: input.actorUserId,
          action: 'INVITATION_REVOKED',
          entityType: 'INVITATION',
          entityId: invitation.id,
          before: { revokedAt: null },
          after: { revokedAt: input.now.toISOString() },
          requestId: input.requestId,
        },
      });

      return ok({ revoked: true });
    });
  }

  async findByTokenHash(tokenHash: string): Promise<PublicInvitationPreview | null> {
    const inv = await prisma.invitation.findUnique({
      where: { tokenHash },
      include: {
        group: {
          select: { id: true, name: true, archivedAt: true },
        },
        creator: {
          select: { name: true },
        },
      },
    });
    if (!inv) {
      return null;
    }
    return {
      id: inv.id,
      groupId: inv.group.id,
      groupName: inv.group.name,
      groupArchivedAt: inv.group.archivedAt,
      inviterName: inv.creator.name,
      expiresAt: inv.expiresAt,
      maxUses: inv.maxUses,
      useCount: inv.useCount,
      revokedAt: inv.revokedAt,
    };
  }

  async acceptInvitation(input: {
    tokenHash: string;
    actorUserId: string;
    requestId: string;
    now: Date;
  }): Promise<ActionResult<{ groupId: string; groupName: string }>> {
    return prisma.$transaction(async (tx) => {
      const invHead = await tx.invitation.findUnique({
        where: { tokenHash: input.tokenHash },
        select: { id: true, groupId: true },
      });

      if (!invHead) {
        return fail(
          'INVITATION_INVALID',
          'This invitation link is invalid, expired, or has been revoked.',
        );
      }

      // Lock group row before invitation row to serialize membership, archive, and revocation changes
      const lockedGroups = await tx.$queryRaw<
        Array<{ id: string; name: string; archived_at: Date | null }>
      >`
        SELECT id, name, archived_at
        FROM expense_group
        WHERE id = ${invHead.groupId}::uuid
        FOR UPDATE
      `;
      const lockedGroup = lockedGroups[0];
      if (!lockedGroup) {
        return fail('INVITATION_INVALID', 'This invitation link is no longer valid.');
      }

      const lockedInvRows = await tx.$queryRaw<
        Array<{
          id: string;
          expires_at: Date;
          max_uses: number;
          use_count: number;
          revoked_at: Date | null;
        }>
      >`
        SELECT id, expires_at, max_uses, use_count, revoked_at
        FROM invitation
        WHERE id = ${invHead.id}::uuid
        FOR UPDATE
      `;
      const inv = lockedInvRows[0];
      if (!inv) {
        return fail(
          'INVITATION_INVALID',
          'This invitation link is invalid, expired, or has been revoked.',
        );
      }

      const existingRow = await tx.groupMember.findUnique({
        where: { groupId_userId: { groupId: lockedGroup.id, userId: input.actorUserId } },
      });

      const validation = validateAcceptInvitation(
        {
          expiresAt: inv.expires_at,
          maxUses: inv.max_uses,
          useCount: inv.use_count,
          revokedAt: inv.revoked_at,
          groupArchivedAt: lockedGroup.archived_at,
        },
        existingRow ? toSnapshot(existingRow) : null,
        input.now,
      );
      if (!validation.ok) {
        return fail(validation.code, validation.message);
      }

      // §12.5 Atomic conditional update prevents over-acceptance races on capped links
      const claimed = await tx.$queryRaw<
        Array<{ id: string; use_count: number; max_uses: number }>
      >`
        UPDATE invitation
        SET use_count = use_count + 1
        WHERE id = ${inv.id}::uuid
          AND revoked_at IS NULL
          AND expires_at > ${input.now}
          AND use_count < max_uses
        RETURNING id, use_count, max_uses
      `;

      const claimedRow = claimed[0];
      if (!claimedRow) {
        const latest = await tx.invitation.findUnique({ where: { id: inv.id } });
        if (latest && latest.useCount >= latest.maxUses) {
          return fail(
            'INVITATION_EXHAUSTED',
            'This invitation link has reached its maximum number of uses.',
          );
        }
        return fail(
          'INVITATION_INVALID',
          'This invitation link is invalid, expired, or has been revoked.',
        );
      }

      // Release this user's pending registration reservation (or clear all once exhausted)
      if (claimedRow.use_count >= claimedRow.max_uses) {
        const { prefix, upperBound } = inviteReservationRange(inv.id);
        await tx.$executeRaw`
          DELETE FROM billo_rate_limit
          WHERE "key" >= ${prefix} AND "key" < ${upperBound}
        `;
      } else {
        await tx.billoRateLimit.deleteMany({
          where: { key: `invite-reg:${inv.id}:user:${input.actorUserId}` },
        });
      }

      // A-12: Create new ACTIVE membership or reactivate a former LEFT / REMOVED membership
      await tx.groupMember.upsert({
        where: { groupId_userId: { groupId: lockedGroup.id, userId: input.actorUserId } },
        create: {
          groupId: lockedGroup.id,
          userId: input.actorUserId,
          role: 'MEMBER',
          status: 'ACTIVE',
          joinedAt: input.now,
        },
        update: {
          role: 'MEMBER',
          status: 'ACTIVE',
          joinedAt: input.now,
          leftAt: null,
          removedBy: null,
        },
      });

      await tx.invitationResponse.upsert({
        where: {
          invitationId_userId: { invitationId: inv.id, userId: input.actorUserId },
        },
        create: {
          invitationId: inv.id,
          userId: input.actorUserId,
          response: 'ACCEPTED',
          respondedAt: input.now,
        },
        update: {
          response: 'ACCEPTED',
          respondedAt: input.now,
        },
      });

      await tx.auditEvent.create({
        data: {
          groupId: lockedGroup.id,
          actorUserId: input.actorUserId,
          action: 'MEMBER_JOINED',
          entityType: 'MEMBER',
          entityId: input.actorUserId,
          before: existingRow ? { status: existingRow.status } : undefined,
          after: { status: 'ACTIVE', role: 'MEMBER', invitationId: inv.id },
          requestId: input.requestId,
        },
      });

      return ok({ groupId: lockedGroup.id, groupName: lockedGroup.name });
    });
  }

  async declineInvitation(input: {
    tokenHash: string;
    actorUserId: string;
    requestId: string;
    now: Date;
  }): Promise<ActionResult<{ declined: true }>> {
    return prisma.$transaction(async (tx) => {
      const invHead = await tx.invitation.findUnique({
        where: { tokenHash: input.tokenHash },
        select: { id: true, groupId: true },
      });
      if (!invHead) {
        return fail(
          'INVITATION_INVALID',
          'This invitation link is invalid, expired, or has been revoked.',
        );
      }

      const lockedGroups = await tx.$queryRaw<Array<{ id: string; archived_at: Date | null }>>`
        SELECT id, archived_at
        FROM expense_group
        WHERE id = ${invHead.groupId}::uuid
        FOR UPDATE
      `;
      const lockedGroup = lockedGroups[0];
      if (!lockedGroup) {
        return fail('INVITATION_INVALID', 'This invitation link is no longer valid.');
      }
      if (lockedGroup.archived_at !== null) {
        return fail(
          'GROUP_ARCHIVED',
          'This group is archived and cannot accept invitation responses right now.',
        );
      }

      const lockedInvRows = await tx.$queryRaw<
        Array<{
          id: string;
          expires_at: Date;
          max_uses: number;
          use_count: number;
          revoked_at: Date | null;
        }>
      >`
        SELECT id, expires_at, max_uses, use_count, revoked_at
        FROM invitation
        WHERE id = ${invHead.id}::uuid
        FOR UPDATE
      `;
      const inv = lockedInvRows[0];
      if (!inv) {
        return fail(
          'INVITATION_INVALID',
          'This invitation link is invalid, expired, or has been revoked.',
        );
      }

      const state = deriveInvitationState(
        {
          expiresAt: inv.expires_at,
          maxUses: inv.max_uses,
          useCount: inv.use_count,
          revokedAt: inv.revoked_at,
        },
        input.now,
      );
      if (state === 'EXHAUSTED') {
        return fail(
          'INVITATION_EXHAUSTED',
          'This invitation link has reached its maximum number of uses.',
        );
      }
      if (state === 'REVOKED' || state === 'EXPIRED') {
        return fail(
          'INVITATION_INVALID',
          'This invitation link is invalid, expired, or has been revoked.',
        );
      }

      await tx.invitationResponse.upsert({
        where: {
          invitationId_userId: { invitationId: inv.id, userId: input.actorUserId },
        },
        create: {
          invitationId: inv.id,
          userId: input.actorUserId,
          response: 'DECLINED',
          respondedAt: input.now,
        },
        update: {
          response: 'DECLINED',
          respondedAt: input.now,
        },
      });

      await tx.auditEvent.create({
        data: {
          groupId: lockedGroup.id,
          actorUserId: input.actorUserId,
          action: 'INVITATION_DECLINED',
          entityType: 'INVITATION',
          entityId: inv.id,
          after: { response: 'DECLINED' },
          requestId: input.requestId,
        },
      });

      return ok({ declined: true });
    });
  }
}
