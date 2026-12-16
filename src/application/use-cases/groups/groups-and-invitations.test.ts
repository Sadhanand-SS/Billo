import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { fail, ok } from '@/application/errors';
import type {
  AuthProviderPort,
  AuthSession,
  LoggerPort,
  RateLimitCheck,
  RateLimitPort,
  TokenCryptoPort,
} from '@/application/ports/auth';
import type {
  GroupDetailRecord,
  GroupRepositoryPort,
  InvitationRepositoryPort,
} from '@/application/ports/groups';
import {
  deriveInvitationState,
  validateAcceptInvitation,
} from '@/domain/invitations/invitation-state';
import {
  type GroupRoleValue,
  type MemberStatusValue,
  canArchiveGroup,
  canLeaveGroup,
  canRemoveMember,
  canRevokeInvitation,
  canUnarchiveGroup,
  canViewGroup,
  requireActiveMember,
} from '@/domain/policies/group-policies';
import { createGroupUseCases } from './group-use-cases';
import { createInvitationUseCases } from './invitation-use-cases';

function createGroupsHarness() {
  const users = new Map<string, { id: string; name: string; email: string }>([
    ['u1', { id: 'u1', name: 'Asha', email: 'asha@billo.test' }],
    ['u2', { id: 'u2', name: 'Bharat', email: 'bharat@billo.test' }],
    ['u3', { id: 'u3', name: 'Chitra', email: 'chitra@billo.test' }],
    ['u4', { id: 'u4', name: 'Dev', email: 'dev@billo.test' }],
  ]);

  const groups = new Map<
    string,
    { id: string; name: string; description: string | null; createdAt: Date; archivedAt: Date | null }
  >();
  const members = new Map<
    string,
    {
      groupId: string;
      userId: string;
      role: GroupRoleValue;
      status: MemberStatusValue;
      joinedAt: Date;
      leftAt: Date | null;
    }
  >();
  const invitations = new Map<
    string,
    {
      id: string;
      groupId: string;
      tokenHash: string;
      createdBy: string;
      createdAt: Date;
      expiresAt: Date;
      maxUses: number;
      useCount: number;
      revokedAt: Date | null;
    }
  >();
  const responses = new Map<string, 'ACCEPTED' | 'DECLINED'>();
  let seq = 0;
  const now = new Date('2026-12-15T10:00:00Z');

  const memberKey = (g: string, u: string) => `${g}:${u}`;
  const getMember = (g: string, u: string) => members.get(memberKey(g, u)) ?? null;

  const authProvider: AuthProviderPort = {
    async signUpWithEmail() {
      throw new Error('unused');
    },
    async signInWithEmail() {
      throw new Error('unused');
    },
    async signOutCurrent() {},
    async revokeAllSessions() {},
    async getSession(headers): Promise<AuthSession | null> {
      const uid = headers.get('x-user-id');
      const user = uid ? users.get(uid) : undefined;
      if (!user) return null;
      return {
        user: { ...user, createdAt: now },
        session: { id: `sess-${uid}`, expiresAt: new Date(now.getTime() + 86400000) },
      };
    },
  };

  const tokenCrypto: TokenCryptoPort = {
    generateOpaqueToken: () => crypto.randomBytes(32).toString('base64url'),
    sha256Hex: (raw) => crypto.createHash('sha256').update(raw, 'utf8').digest('hex'),
  };

  const rateLimiter: RateLimitPort = {
    async check(): Promise<RateLimitCheck> {
      return { allowed: true, remaining: 30, resetAt: now };
    },
    async consume(): Promise<RateLimitCheck> {
      return { allowed: true, remaining: 29, resetAt: now };
    },
    async reset() {},
  };

  const logger: LoggerPort = { info() {}, error() {} };
  const clock = { now: () => now };
  const ids = {
    nextId: () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`,
  };

  const groupRepo: GroupRepositoryPort = {
    async createGroup(input) {
      const id = ids.nextId();
      groups.set(id, {
        id,
        name: input.name,
        description: input.description,
        createdAt: input.now,
        archivedAt: null,
      });
      members.set(memberKey(id, input.actorUserId), {
        groupId: id,
        userId: input.actorUserId,
        role: 'OWNER',
        status: 'ACTIVE',
        joinedAt: input.now,
        leftAt: null,
      });
      return ok({ id, name: input.name });
    },
    async listGroupsForUser(userId) {
      return [...members.values()]
        .filter((m) => m.userId === userId)
        .map((m) => {
          const g = groups.get(m.groupId)!;
          const activeMemberCount = [...members.values()].filter(
            (x) => x.groupId === g.id && x.status === 'ACTIVE',
          ).length;
          return {
            id: g.id,
            name: g.name,
            description: g.description,
            createdAt: g.createdAt,
            archivedAt: g.archivedAt,
            myRole: m.role,
            myStatus: m.status,
            activeMemberCount,
          };
        });
    },
    async getGroupDetail(groupId, actorUserId): Promise<GroupDetailRecord | null> {
      const g = groups.get(groupId);
      const my = getMember(groupId, actorUserId);
      if (!g || !my || !canViewGroup(my)) return null;
      return {
        id: g.id,
        name: g.name,
        description: g.description,
        createdAt: g.createdAt,
        archivedAt: g.archivedAt,
        myMembership: my,
        members: [...members.values()]
          .filter((m) => m.groupId === groupId)
          .map((m) => {
            const u = users.get(m.userId)!;
            return {
              userId: m.userId,
              name: u.name,
              email: u.email,
              role: m.role,
              status: m.status,
              joinedAt: m.joinedAt,
              leftAt: m.leftAt,
            };
          }),
        invitations:
          my.status === 'ACTIVE'
            ? [...invitations.values()]
                .filter((i) => i.groupId === groupId)
                .map((i) => ({
                  id: i.id,
                  groupId: i.groupId,
                  createdBy: i.createdBy,
                  creatorName: users.get(i.createdBy)!.name,
                  createdAt: i.createdAt,
                  expiresAt: i.expiresAt,
                  maxUses: i.maxUses,
                  useCount: i.useCount,
                  revokedAt: i.revokedAt,
                  inviteeEmail: null,
                }))
            : [],
      };
    },
    async updateGroup(input) {
      const g = groups.get(input.groupId);
      const actor = g ? getMember(input.groupId, input.actorUserId) : null;
      const check = requireActiveMember(actor);
      if (!g || !check.allowed) return fail('NOT_A_MEMBER', "This group isn't available to you.");
      if (check.membership.role !== 'OWNER') return fail('FORBIDDEN', 'Owner only.');
      if (g.archivedAt) return fail('GROUP_ARCHIVED', 'Archived.');
      g.name = input.name;
      g.description = input.description;
      return ok({ id: g.id, name: g.name, description: g.description });
    },
    async archiveGroup(input) {
      const g = groups.get(input.groupId);
      const actor = g ? getMember(input.groupId, input.actorUserId) : null;
      const decision = canArchiveGroup(actor, Boolean(g?.archivedAt), [0]);
      if (!g || !decision.allowed) return fail(decision.allowed ? 'NOT_A_MEMBER' : decision.code, decision.allowed ? '' : decision.message);
      g.archivedAt = input.now;
      return ok({ archivedAt: input.now });
    },
    async unarchiveGroup(input) {
      const g = groups.get(input.groupId);
      const actor = g ? getMember(input.groupId, input.actorUserId) : null;
      const decision = canUnarchiveGroup(actor, Boolean(g?.archivedAt));
      if (!g || !decision.allowed) return fail(decision.allowed ? 'NOT_A_MEMBER' : decision.code, decision.allowed ? '' : decision.message);
      g.archivedAt = null;
      return ok({ unarchived: true });
    },
    async transferOwnership(input) {
      const actor = getMember(input.groupId, input.actorUserId);
      const target = getMember(input.groupId, input.targetUserId);
      if (!actor || actor.status !== 'ACTIVE') return fail('NOT_A_MEMBER', 'Not active.');
      if (actor.role !== 'OWNER') return fail('FORBIDDEN', 'Owner only.');
      if (!target || target.status !== 'ACTIVE') return fail('MEMBER_NOT_ACTIVE', 'Target not active.');
      actor.role = 'MEMBER';
      target.role = 'OWNER';
      return ok({ newOwnerUserId: target.userId });
    },
    async leaveGroup(input) {
      const actor = getMember(input.groupId, input.actorUserId);
      const decision = canLeaveGroup(actor, 0);
      if (!decision.allowed) return fail(decision.code, decision.message);
      actor!.status = 'LEFT';
      actor!.leftAt = input.now;
      return ok({ left: true });
    },
    async removeMember(input) {
      const actor = getMember(input.groupId, input.actorUserId);
      const target = getMember(input.groupId, input.targetUserId);
      const decision = canRemoveMember(actor, target, 0);
      if (!decision.allowed) return fail(decision.code, decision.message);
      target!.status = 'REMOVED';
      target!.leftAt = input.now;
      return ok({ removedUserId: input.targetUserId });
    },
  };

  const invitationRepo: InvitationRepositoryPort = {
    async createInvitation(input) {
      const g = groups.get(input.groupId);
      const actor = g ? getMember(input.groupId, input.actorUserId) : null;
      const active = requireActiveMember(actor);
      if (!g || !active.allowed) return fail('NOT_A_MEMBER', "This group isn't available to you.");
      if (g.archivedAt) return fail('GROUP_ARCHIVED', 'Archived.');
      const id = ids.nextId();
      invitations.set(id, {
        id,
        groupId: input.groupId,
        tokenHash: input.tokenHash,
        createdBy: input.actorUserId,
        createdAt: input.now,
        expiresAt: input.expiresAt,
        maxUses: input.maxUses,
        useCount: 0,
        revokedAt: null,
      });
      return ok({ id, expiresAt: input.expiresAt, maxUses: input.maxUses });
    },
    async revokeInvitation(input) {
      const inv = invitations.get(input.invitationId);
      if (!inv || inv.groupId !== input.groupId) return fail('INVITATION_INVALID', 'Invalid.');
      const actor = getMember(input.groupId, input.actorUserId);
      const decision = canRevokeInvitation(actor, inv.createdBy);
      if (!decision.allowed) return fail(decision.code, decision.message);
      inv.revokedAt = input.now;
      return ok({ revoked: true });
    },
    async findByTokenHash(tokenHash) {
      const inv = [...invitations.values()].find((i) => i.tokenHash === tokenHash);
      if (!inv) return null;
      const g = groups.get(inv.groupId)!;
      return {
        id: inv.id,
        groupId: inv.groupId,
        groupName: g.name,
        groupArchivedAt: g.archivedAt,
        inviterName: users.get(inv.createdBy)!.name,
        expiresAt: inv.expiresAt,
        maxUses: inv.maxUses,
        useCount: inv.useCount,
        revokedAt: inv.revokedAt,
      };
    },
    async acceptInvitation(input) {
      const inv = [...invitations.values()].find((i) => i.tokenHash === input.tokenHash);
      if (!inv) return fail('INVITATION_INVALID', 'Invalid.');
      const g = groups.get(inv.groupId)!;
      const existing = getMember(inv.groupId, input.actorUserId);
      const validation = validateAcceptInvitation(
        { ...inv, groupArchivedAt: g.archivedAt },
        existing,
        input.now,
      );
      if (!validation.ok) return fail(validation.code, validation.message);
      if (inv.useCount >= inv.maxUses) return fail('INVITATION_EXHAUSTED', 'Exhausted.');
      inv.useCount += 1;
      members.set(memberKey(inv.groupId, input.actorUserId), {
        groupId: inv.groupId,
        userId: input.actorUserId,
        role: 'MEMBER',
        status: 'ACTIVE',
        joinedAt: input.now,
        leftAt: null,
      });
      responses.set(`${inv.id}:${input.actorUserId}`, 'ACCEPTED');
      return ok({ groupId: g.id, groupName: g.name });
    },
    async declineInvitation(input) {
      const inv = [...invitations.values()].find((i) => i.tokenHash === input.tokenHash);
      if (!inv) return fail('INVITATION_INVALID', 'Invalid.');
      const state = deriveInvitationState(inv, input.now);
      if (state !== 'OPEN') return fail('INVITATION_INVALID', 'Invalid.');
      responses.set(`${inv.id}:${input.actorUserId}`, 'DECLINED');
      return ok({ declined: true });
    },
  };

  return {
    invitations,
    responses,
    groupUseCases: createGroupUseCases({ authProvider, groupRepo, clock, ids, logger }),
    invitationUseCases: createInvitationUseCases({
      authProvider,
      invitationRepo,
      rateLimiter,
      crypto: tokenCrypto,
      clock,
      ids,
      logger,
    }),
  };
}

describe('Phase 3 Groups & Invitations use cases', () => {
  it('creates a group, issues hashed invite links, and allows only one winner on a single-use race', async () => {
    const h = createGroupsHarness();
    const created = await h.groupUseCases.createGroup({
      name: 'Goa Trip',
      description: 'December getaway',
      headers: new Headers({ 'x-user-id': 'u1' }),
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const inv = await h.invitationUseCases.createInvitation({
      groupId: created.data.id,
      maxUses: 1,
      expiryDays: 7,
      headers: new Headers({ 'x-user-id': 'u1' }),
    });
    expect(inv.ok).toBe(true);
    if (!inv.ok) return;

    const rawToken = decodeURIComponent(inv.data.invitePath.split('/invite/')[1]!);
    const stored = [...h.invitations.values()][0]!;
    expect(stored.tokenHash).not.toBe(rawToken);
    expect(stored.tokenHash).toHaveLength(64);

    // Concurrent single-use acceptance (§5.3 AC)
    const [r1, r2] = await Promise.all([
      h.invitationUseCases.acceptInvitation({
        rawToken,
        headers: new Headers({ 'x-user-id': 'u2' }),
      }),
      h.invitationUseCases.acceptInvitation({
        rawToken,
        headers: new Headers({ 'x-user-id': 'u3' }),
      }),
    ]);

    const successes = [r1, r2].filter((r) => r.ok);
    const failures = [r1, r2].filter((r) => !r.ok);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    if (!failures[0]!.ok) {
      expect(failures[0]!.code).toBe('INVITATION_EXHAUSTED');
    }
  });

  it('enforces authorization matrix: non-members, pending invitees, former members, and ownership transfer', async () => {
    const h = createGroupsHarness();
    const created = await h.groupUseCases.createGroup({
      name: 'Flat 402',
      headers: new Headers({ 'x-user-id': 'u1' }),
    });
    if (!created.ok) throw new Error('failed to create');
    const groupId = created.data.id;

    // Non-member cannot view group (NOT_A_MEMBER)
    const nonMemberRead = await h.groupUseCases.getGroupDetail(
      groupId,
      new Headers({ 'x-user-id': 'u4' }),
    );
    expect(nonMemberRead.ok).toBe(false);
    if (!nonMemberRead.ok) expect(nonMemberRead.code).toBe('NOT_A_MEMBER');

    // Invite created; u4 declines -> no membership created (FR-INV-7)
    const inv = await h.invitationUseCases.createInvitation({
      groupId,
      maxUses: 5,
      expiryDays: 7,
      headers: new Headers({ 'x-user-id': 'u1' }),
    });
    if (!inv.ok) throw new Error('failed to invite');
    const rawToken = decodeURIComponent(inv.data.invitePath.split('/invite/')[1]!);

    const declined = await h.invitationUseCases.declineInvitation({
      rawToken,
      headers: new Headers({ 'x-user-id': 'u4' }),
    });
    expect(declined.ok).toBe(true);
    const stillNonMember = await h.groupUseCases.getGroupDetail(
      groupId,
      new Headers({ 'x-user-id': 'u4' }),
    );
    expect(stillNonMember.ok).toBe(false);

    // u2 accepts, tries to edit group (FORBIDDEN), then leaves (status=LEFT)
    await h.invitationUseCases.acceptInvitation({
      rawToken,
      headers: new Headers({ 'x-user-id': 'u2' }),
    });
    const memberEdit = await h.groupUseCases.updateGroup({
      groupId,
      name: 'Hacked',
      headers: new Headers({ 'x-user-id': 'u2' }),
    });
    expect(memberEdit.ok).toBe(false);
    if (!memberEdit.ok) expect(memberEdit.code).toBe('FORBIDDEN');

    const left = await h.groupUseCases.leaveGroup({
      groupId,
      headers: new Headers({ 'x-user-id': 'u2' }),
    });
    expect(left.ok).toBe(true);

    // Former member retains read-only access (OD-9a), cannot create invites
    const formerRead = await h.groupUseCases.getGroupDetail(
      groupId,
      new Headers({ 'x-user-id': 'u2' }),
    );
    expect(formerRead.ok).toBe(true);
    const formerInvite = await h.invitationUseCases.createInvitation({
      groupId,
      headers: new Headers({ 'x-user-id': 'u2' }),
    });
    expect(formerInvite.ok).toBe(false);
    if (!formerInvite.ok) expect(formerInvite.code).toBe('NOT_A_MEMBER');

    // Former member rejoins via invitation (A-12)
    const rejoin = await h.invitationUseCases.acceptInvitation({
      rawToken,
      headers: new Headers({ 'x-user-id': 'u2' }),
    });
    expect(rejoin.ok).toBe(true);

    // Owner cannot leave before transferring ownership (OD-10)
    const ownerLeaveBlocked = await h.groupUseCases.leaveGroup({
      groupId,
      headers: new Headers({ 'x-user-id': 'u1' }),
    });
    expect(ownerLeaveBlocked.ok).toBe(false);
    if (!ownerLeaveBlocked.ok) expect(ownerLeaveBlocked.code).toBe('FORBIDDEN');

    const transferred = await h.groupUseCases.transferOwnership({
      groupId,
      targetUserId: 'u2',
      headers: new Headers({ 'x-user-id': 'u1' }),
    });
    expect(transferred.ok).toBe(true);

    const oldOwnerLeaves = await h.groupUseCases.leaveGroup({
      groupId,
      headers: new Headers({ 'x-user-id': 'u1' }),
    });
    expect(oldOwnerLeaves.ok).toBe(true);

    // Revoking invitation blocks future acceptance
    const revoked = await h.invitationUseCases.revokeInvitation({
      groupId,
      invitationId: inv.data.id,
      headers: new Headers({ 'x-user-id': 'u2' }),
    });
    expect(revoked.ok).toBe(true);

    const acceptAfterRevoke = await h.invitationUseCases.acceptInvitation({
      rawToken,
      headers: new Headers({ 'x-user-id': 'u3' }),
    });
    expect(acceptAfterRevoke.ok).toBe(false);
    if (!acceptAfterRevoke.ok) expect(acceptAfterRevoke.code).toBe('INVITATION_INVALID');
  });
});
