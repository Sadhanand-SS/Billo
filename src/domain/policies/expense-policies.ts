import { type MembershipSnapshot, type PolicyDecision, requireActiveMember } from './group-policies';

/**
 * OD-2a (DR-006): Any active member may edit or soft-delete an expense
 * in a non-archived group.
 */
export function canEditExpense(
  actor: MembershipSnapshot | null | undefined,
  isGroupArchived: boolean,
): PolicyDecision {
  const activeCheck = requireActiveMember(actor);
  if (!activeCheck.allowed) {
    return activeCheck;
  }
  if (isGroupArchived) {
    return {
      allowed: false,
      code: 'GROUP_ARCHIVED',
      message: 'Archived groups are read-only.',
    };
  }
  return { allowed: true };
}
