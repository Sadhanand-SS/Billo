import { formatINR, toPaise } from '../money/paise';

export type GroupRoleValue = 'OWNER' | 'MEMBER';
export type MemberStatusValue = 'ACTIVE' | 'LEFT' | 'REMOVED';

export type MembershipSnapshot = {
  groupId: string;
  userId: string;
  role: GroupRoleValue;
  status: MemberStatusValue;
};

export type PolicyDecision =
  | { allowed: true }
  | {
      allowed: false;
      code: 'NOT_A_MEMBER' | 'FORBIDDEN' | 'OUTSTANDING_BALANCE' | 'GROUP_ARCHIVED' | 'VALIDATION_FAILED';
      message: string;
    };

export function requireActiveMember(
  membership: MembershipSnapshot | null | undefined,
): { allowed: true; membership: MembershipSnapshot } | { allowed: false; code: 'NOT_A_MEMBER'; message: string } {
  if (!membership || membership.status !== 'ACTIVE') {
    return {
      allowed: false,
      code: 'NOT_A_MEMBER',
      message: "This group isn't available to you.",
    };
  }
  return { allowed: true, membership };
}

/**
 * OD-9a (DR-004): Active and former (LEFT / REMOVED) members may view group history.
 * Non-members and pending invitees receive false (NOT_A_MEMBER).
 */
export function canViewGroup(membership: MembershipSnapshot | null | undefined): boolean {
  return membership !== null && membership !== undefined;
}

/**
 * C-26 (DR-009 / RC-18): Only the active group owner may clear expenses or reset settlements.
 */
export function canClearGroup(actor: MembershipSnapshot | null | undefined): PolicyDecision {
  const activeCheck = requireActiveMember(actor);
  if (!activeCheck.allowed) {
    return activeCheck;
  }
  if (activeCheck.membership.role !== 'OWNER') {
    return {
      allowed: false,
      code: 'FORBIDDEN',
      message: 'Only the group owner can clear this group.',
    };
  }
  return { allowed: true };
}

/**
 * OD-3a (DR-003): Owner only, reversible, allowed only when every net balance is 0 paise.
 */
export function canArchiveGroup(
  actor: MembershipSnapshot | null | undefined,
  isAlreadyArchived: boolean,
  memberNetBalancesPaise: readonly number[],
): PolicyDecision {
  const activeCheck = requireActiveMember(actor);
  if (!activeCheck.allowed) {
    return activeCheck;
  }
  if (activeCheck.membership.role !== 'OWNER') {
    return {
      allowed: false,
      code: 'FORBIDDEN',
      message: 'Only the group owner can archive this group.',
    };
  }
  if (isAlreadyArchived) {
    return {
      allowed: false,
      code: 'GROUP_ARCHIVED',
      message: 'This group is already archived.',
    };
  }
  const hasNonZero = memberNetBalancesPaise.some((net) => net !== 0);
  if (hasNonZero) {
    return {
      allowed: false,
      code: 'OUTSTANDING_BALANCE',
      message: 'All member balances must be settled (₹0.00) before archiving this group.',
    };
  }
  return { allowed: true };
}

export function canUnarchiveGroup(
  actor: MembershipSnapshot | null | undefined,
  isArchived: boolean,
): PolicyDecision {
  const activeCheck = requireActiveMember(actor);
  if (!activeCheck.allowed) {
    return activeCheck;
  }
  if (activeCheck.membership.role !== 'OWNER') {
    return {
      allowed: false,
      code: 'FORBIDDEN',
      message: 'Only the group owner can unarchive this group.',
    };
  }
  if (!isArchived) {
    return {
      allowed: false,
      code: 'VALIDATION_FAILED',
      message: 'This group is already active.',
    };
  }
  return { allowed: true };
}

/**
 * OD-1a placeholder + OD-10 (DR-005):
 * Active members may leave when their net balance is 0.
 * The owner must transfer ownership before leaving.
 */
export function canLeaveGroup(
  actor: MembershipSnapshot | null | undefined,
  actorNetBalancePaise: number,
): PolicyDecision {
  const activeCheck = requireActiveMember(actor);
  if (!activeCheck.allowed) {
    return activeCheck;
  }
  if (activeCheck.membership.role === 'OWNER') {
    return {
      allowed: false,
      code: 'FORBIDDEN',
      message: 'Transfer ownership to another active member before leaving this group.',
    };
  }
  if (actorNetBalancePaise !== 0) {
    const absText = formatINR(toPaise(Math.abs(actorNetBalancePaise)));
    return {
      allowed: false,
      code: 'OUTSTANDING_BALANCE',
      message:
        actorNetBalancePaise < 0
          ? `You can't leave yet: you owe ${absText} in this group. Settle up first.`
          : `You can't leave yet: you are still owed ${absText} in this group. Settle up first.`,
    };
  }
  return { allowed: true };
}

/**
 * OD-10 (DR-005): Owner may remove an active MEMBER whose net balance is 0.
 */
export function canRemoveMember(
  actor: MembershipSnapshot | null | undefined,
  target: MembershipSnapshot | null | undefined,
  targetNetBalancePaise: number,
): PolicyDecision {
  const activeCheck = requireActiveMember(actor);
  if (!activeCheck.allowed) {
    return activeCheck;
  }
  if (activeCheck.membership.role !== 'OWNER') {
    return {
      allowed: false,
      code: 'FORBIDDEN',
      message: 'Only the group owner can remove members.',
    };
  }
  if (!target || target.status !== 'ACTIVE') {
    return {
      allowed: false,
      code: 'VALIDATION_FAILED',
      message: 'Only active members can be removed.',
    };
  }
  if (target.userId === activeCheck.membership.userId || target.role === 'OWNER') {
    return {
      allowed: false,
      code: 'FORBIDDEN',
      message: 'The group owner cannot be removed. Transfer ownership first.',
    };
  }
  if (targetNetBalancePaise !== 0) {
    const absText = formatINR(toPaise(Math.abs(targetNetBalancePaise)));
    return {
      allowed: false,
      code: 'OUTSTANDING_BALANCE',
      message: `This member still has an unsettled balance (${absText}) and cannot be removed yet.`,
    };
  }
  return { allowed: true };
}

export function canRevokeInvitation(
  actor: MembershipSnapshot | null | undefined,
  invitationCreatorUserId: string,
): PolicyDecision {
  const activeCheck = requireActiveMember(actor);
  if (!activeCheck.allowed) {
    return activeCheck;
  }
  if (
    activeCheck.membership.role !== 'OWNER' &&
    activeCheck.membership.userId !== invitationCreatorUserId
  ) {
    return {
      allowed: false,
      code: 'FORBIDDEN',
      message: 'Only the invitation creator or the group owner can revoke this invitation.',
    };
  }
  return { allowed: true };
}
