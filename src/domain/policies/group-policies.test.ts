import { describe, expect, it } from 'vitest';
import {
  deriveInvitationState,
  validateAcceptInvitation,
} from '@/domain/invitations/invitation-state';
import {
  type MembershipSnapshot,
  canArchiveGroup,
  canClearGroup,
  canLeaveGroup,
  canRemoveMember,
  canRevokeInvitation,
  canUnarchiveGroup,
  canViewGroup,
  requireActiveMember,
} from './group-policies';

const owner: MembershipSnapshot = { groupId: 'g1', userId: 'u1', role: 'OWNER', status: 'ACTIVE' };
const member: MembershipSnapshot = { groupId: 'g1', userId: 'u2', role: 'MEMBER', status: 'ACTIVE' };
const leftMember: MembershipSnapshot = { groupId: 'g1', userId: 'u3', role: 'MEMBER', status: 'LEFT' };
const removedMember: MembershipSnapshot = { groupId: 'g1', userId: 'u4', role: 'MEMBER', status: 'REMOVED' };

describe('Group & membership domain policies (OD-3a, OD-9a, OD-10)', () => {
  it('enforces requireActiveMember and canViewGroup (OD-9a)', () => {
    expect(requireActiveMember(owner).allowed).toBe(true);
    expect(requireActiveMember(leftMember)).toEqual({
      allowed: false,
      code: 'NOT_A_MEMBER',
      message: "This group isn't available to you.",
    });
    expect(requireActiveMember(null).allowed).toBe(false);

    expect(canViewGroup(owner)).toBe(true);
    expect(canViewGroup(leftMember)).toBe(true);
    expect(canViewGroup(removedMember)).toBe(true);
    expect(canViewGroup(null)).toBe(false);
  });

  it('enforces archive rules: owner only, zero net balances, reversible (OD-3a)', () => {
    expect(canArchiveGroup(member, false, [0, 0])).toMatchObject({ allowed: false, code: 'FORBIDDEN' });
    expect(canArchiveGroup(owner, false, [100, -100])).toMatchObject({
      allowed: false,
      code: 'OUTSTANDING_BALANCE',
    });
    expect(canArchiveGroup(owner, true, [0, 0])).toMatchObject({
      allowed: false,
      code: 'GROUP_ARCHIVED',
    });
    expect(canArchiveGroup(owner, false, [0, 0])).toEqual({ allowed: true });

    expect(canUnarchiveGroup(member, true)).toMatchObject({ allowed: false, code: 'FORBIDDEN' });
    expect(canUnarchiveGroup(owner, true)).toEqual({ allowed: true });

    expect(canClearGroup(owner)).toEqual({ allowed: true });
    expect(canClearGroup(member)).toMatchObject({ allowed: false, code: 'FORBIDDEN' });
    expect(canClearGroup(leftMember)).toMatchObject({ allowed: false, code: 'NOT_A_MEMBER' });
    expect(canClearGroup(removedMember)).toMatchObject({ allowed: false, code: 'NOT_A_MEMBER' });
    expect(canClearGroup(null)).toMatchObject({ allowed: false, code: 'NOT_A_MEMBER' });
  });

  it('enforces leave and removal rules including owner departure (OD-10)', () => {
    expect(canLeaveGroup(owner, 0)).toMatchObject({ allowed: false, code: 'FORBIDDEN' });
    expect(canLeaveGroup(member, -500)).toMatchObject({
      allowed: false,
      code: 'OUTSTANDING_BALANCE',
    });
    expect(canLeaveGroup(member, 0)).toEqual({ allowed: true });

    expect(canRemoveMember(member, leftMember, 0)).toMatchObject({ allowed: false, code: 'FORBIDDEN' });
    expect(canRemoveMember(owner, owner, 0)).toMatchObject({ allowed: false, code: 'FORBIDDEN' });
    expect(canRemoveMember(owner, member, 250)).toMatchObject({
      allowed: false,
      code: 'OUTSTANDING_BALANCE',
    });
    expect(canRemoveMember(owner, member, 0)).toEqual({ allowed: true });
  });

  it('allows creator or owner to revoke an invitation', () => {
    expect(canRevokeInvitation(member, 'u2')).toEqual({ allowed: true });
    expect(canRevokeInvitation(owner, 'u2')).toEqual({ allowed: true });
    expect(canRevokeInvitation(member, 'u99')).toMatchObject({ allowed: false, code: 'FORBIDDEN' });
    expect(canRevokeInvitation(leftMember, 'u3')).toMatchObject({
      allowed: false,
      code: 'NOT_A_MEMBER',
    });
  });
});

describe('Invitation state machine (§5.3)', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  const future = new Date('2026-12-22T12:00:00Z');
  const past = new Date('2026-12-14T12:00:00Z');

  it('derives OPEN, EXPIRED, EXHAUSTED, and REVOKED states', () => {
    expect(deriveInvitationState({ expiresAt: future, maxUses: 2, useCount: 1, revokedAt: null }, now)).toBe('OPEN');
    expect(deriveInvitationState({ expiresAt: future, maxUses: 1, useCount: 1, revokedAt: null }, now)).toBe('EXHAUSTED');
    expect(deriveInvitationState({ expiresAt: past, maxUses: 2, useCount: 0, revokedAt: null }, now)).toBe('EXPIRED');
    expect(deriveInvitationState({ expiresAt: future, maxUses: 2, useCount: 0, revokedAt: now }, now)).toBe('REVOKED');
  });

  it('validates acceptance against archive status and existing membership', () => {
    expect(
      validateAcceptInvitation(
        { expiresAt: future, maxUses: 1, useCount: 0, revokedAt: null, groupArchivedAt: now },
        null,
        now,
      ),
    ).toMatchObject({ ok: false, code: 'GROUP_ARCHIVED' });

    expect(
      validateAcceptInvitation(
        { expiresAt: future, maxUses: 2, useCount: 0, revokedAt: null, groupArchivedAt: null },
        member,
        now,
      ),
    ).toMatchObject({ ok: false, code: 'ALREADY_MEMBER' });

    expect(
      validateAcceptInvitation(
        { expiresAt: future, maxUses: 2, useCount: 0, revokedAt: null, groupArchivedAt: null },
        leftMember,
        now,
      ),
    ).toEqual({ ok: true });
  });
});
