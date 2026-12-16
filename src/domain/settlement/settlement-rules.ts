import { isValidCalendarDateString, todayIstDateString } from '../expenses/date-ist';
import { MAX_EXPENSE_PAISE, formatINR, toPaise } from '../money/paise';
import { type MembershipSnapshot, requireActiveMember } from '../policies/group-policies';

export type SettlementPolicyDecision =
  | { allowed: true }
  | {
      allowed: false;
      code:
        | 'NOT_A_MEMBER'
        | 'FORBIDDEN'
        | 'MEMBER_NOT_ACTIVE'
        | 'SAME_PARTY'
        | 'SETTLEMENT_EXCEEDS_BALANCE'
        | 'VALIDATION_FAILED'
        | 'FORMER_MEMBER_AFFECTED';
      message: string;
    };

/**
 * OD-6a: Either party (payer or payee) who is an ACTIVE member of the group may record a settlement.
 */
export function canRecordSettlement(
  actor: MembershipSnapshot | null | undefined,
  fromUserId: string,
  toUserId: string,
): SettlementPolicyDecision {
  const activeCheck = requireActiveMember(actor);
  if (!activeCheck.allowed) {
    return activeCheck;
  }

  if (
    activeCheck.membership.userId !== fromUserId &&
    activeCheck.membership.userId !== toUserId
  ) {
    return {
      allowed: false,
      code: 'FORBIDDEN',
      message: 'You can only record settlements where you are the payer or the recipient.',
    };
  }

  return { allowed: true };
}

/**
 * OD-7a & RC-06 (INV-11): Either party (payer or payee) who is an ACTIVE member may void a
 * non-void settlement once, provided both settlement parties are currently ACTIVE (so voiding
 * never reopens a debt for a departed LEFT / REMOVED member).
 */
export function canVoidSettlement(
  actor: MembershipSnapshot | null | undefined,
  settlement: {
    fromUserId: string;
    toUserId: string;
    voidedAt: Date | null;
    bothPartiesActive: boolean;
  },
): SettlementPolicyDecision {
  const activeCheck = requireActiveMember(actor);
  if (!activeCheck.allowed) {
    return activeCheck;
  }

  if (
    activeCheck.membership.userId !== settlement.fromUserId &&
    activeCheck.membership.userId !== settlement.toUserId
  ) {
    return {
      allowed: false,
      code: 'FORBIDDEN',
      message: 'Only the payer or recipient can void this settlement.',
    };
  }

  if (settlement.voidedAt !== null) {
    return {
      allowed: false,
      code: 'VALIDATION_FAILED',
      message: 'This settlement has already been voided.',
    };
  }

  if (!settlement.bothPartiesActive) {
    return {
      allowed: false,
      code: 'FORMER_MEMBER_AFFECTED',
      message:
        'A party to this settlement has left the group, so voiding it would reopen a balance for them. Re-invite them first.',
    };
  }

  return { allowed: true };
}

/**
 * OD-5a cap: maximum settlement between payer and payee is min(|payerNet|, payeeNet)
 * when payerNet < 0 and payeeNet > 0; otherwise 0.
 */
export function maxSettlementAllowedPaise(payerNetPaise: number, payeeNetPaise: number): number {
  if (payerNetPaise >= 0 || payeeNetPaise <= 0) {
    return 0;
  }
  return Math.min(-payerNetPaise, payeeNetPaise);
}

/**
 * Validates settlement parties, amount, date, and OD-5a balance cap.
 */
export function validateSettlement(input: {
  fromUserId: string;
  toUserId: string;
  fromMember: MembershipSnapshot | null | undefined;
  toMember: MembershipSnapshot | null | undefined;
  payerNetPaise: number;
  payeeNetPaise: number;
  amountPaise: number;
  settledOn: string;
  now: Date;
}): SettlementPolicyDecision {
  if (input.fromUserId === input.toUserId) {
    return {
      allowed: false,
      code: 'SAME_PARTY',
      message: 'Payer and recipient must be different members.',
    };
  }

  if (!input.fromMember || input.fromMember.status !== 'ACTIVE') {
    return {
      allowed: false,
      code: 'MEMBER_NOT_ACTIVE',
      message: 'The payer must be an active member of this group.',
    };
  }

  if (!input.toMember || input.toMember.status !== 'ACTIVE') {
    return {
      allowed: false,
      code: 'MEMBER_NOT_ACTIVE',
      message: 'The recipient must be an active member of this group.',
    };
  }

  if (
    !Number.isSafeInteger(input.amountPaise) ||
    input.amountPaise < 1 ||
    input.amountPaise > MAX_EXPENSE_PAISE
  ) {
    return {
      allowed: false,
      code: 'VALIDATION_FAILED',
      message: `Settlement amount must be between ₹0.01 and ${formatINR(MAX_EXPENSE_PAISE)}.`,
    };
  }

  const trimmedDate = input.settledOn.trim();
  if (!isValidCalendarDateString(trimmedDate)) {
    return {
      allowed: false,
      code: 'VALIDATION_FAILED',
      message: 'Enter a valid settlement date.',
    };
  }
  const todayIst = todayIstDateString(input.now);
  if (trimmedDate > todayIst) {
    return {
      allowed: false,
      code: 'VALIDATION_FAILED',
      message: 'Future-dated settlements are not allowed. Choose today or an earlier date.',
    };
  }

  if (input.payerNetPaise >= 0) {
    return {
      allowed: false,
      code: 'SETTLEMENT_EXCEEDS_BALANCE',
      message: 'This payer does not currently owe anything in the group.',
    };
  }

  if (input.payeeNetPaise <= 0) {
    return {
      allowed: false,
      code: 'SETTLEMENT_EXCEEDS_BALANCE',
      message: 'This recipient is not currently owed anything in the group.',
    };
  }

  const capPaise = maxSettlementAllowedPaise(input.payerNetPaise, input.payeeNetPaise);
  if (input.amountPaise > capPaise) {
    return {
      allowed: false,
      code: 'SETTLEMENT_EXCEEDS_BALANCE',
      message: `Settlement exceeds the allowed balance (maximum ${formatINR(toPaise(capPaise))}).`,
    };
  }

  return { allowed: true };
}
