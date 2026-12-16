import type { MembershipSnapshot } from '../policies/group-policies';

export const INVITATION_DEFAULT_EXPIRY_DAYS = 7;
export const INVITATION_MIN_EXPIRY_DAYS = 1;
export const INVITATION_MAX_EXPIRY_DAYS = 30;
export const INVITATION_DEFAULT_MAX_USES = 1;
export const INVITATION_MIN_MAX_USES = 1;
export const INVITATION_MAX_MAX_USES = 10;

export const INVITATION_LOOKUP_RATE_LIMIT = {
  max: 30,
  windowMs: 10 * 60 * 1000,
} as const;

export type InvitationState = 'OPEN' | 'EXHAUSTED' | 'REVOKED' | 'EXPIRED';

export type InvitationLifecycleFields = {
  expiresAt: Date;
  maxUses: number;
  useCount: number;
  revokedAt: Date | null;
};

/**
 * §5.3 state machine: EXHAUSTED and EXPIRED are derived, not stored.
 */
export function deriveInvitationState(
  inv: InvitationLifecycleFields,
  now: Date,
): InvitationState {
  if (inv.revokedAt !== null) {
    return 'REVOKED';
  }
  if (inv.expiresAt.getTime() <= now.getTime()) {
    return 'EXPIRED';
  }
  if (inv.useCount >= inv.maxUses) {
    return 'EXHAUSTED';
  }
  return 'OPEN';
}

export function validateAcceptInvitation(
  inv: InvitationLifecycleFields & { groupArchivedAt: Date | null },
  existingMembership: MembershipSnapshot | null,
  now: Date,
):
  | { ok: true }
  | {
      ok: false;
      code: 'INVITATION_INVALID' | 'INVITATION_EXHAUSTED' | 'ALREADY_MEMBER' | 'GROUP_ARCHIVED';
      message: string;
    } {
  const state = deriveInvitationState(inv, now);
  if (state === 'EXHAUSTED') {
    return {
      ok: false,
      code: 'INVITATION_EXHAUSTED',
      message: 'This invitation link has reached its maximum number of uses.',
    };
  }
  if (state === 'REVOKED' || state === 'EXPIRED') {
    return {
      ok: false,
      code: 'INVITATION_INVALID',
      message: 'This invitation link is invalid, expired, or has been revoked.',
    };
  }
  if (inv.groupArchivedAt !== null) {
    return {
      ok: false,
      code: 'GROUP_ARCHIVED',
      message: 'This group is archived and cannot accept new members right now.',
    };
  }
  if (existingMembership?.status === 'ACTIVE') {
    return {
      ok: false,
      code: 'ALREADY_MEMBER',
      message: 'You are already an active member of this group.',
    };
  }
  return { ok: true };
}
