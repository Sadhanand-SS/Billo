export type CanRegisterInput = {
  hasValidInvitation: boolean;
  isFirstUser: boolean;
};

export type CanRegisterDecision =
  | { allowed: true }
  | { allowed: false; code: 'FORBIDDEN'; reason: string };

/**
 * OD-4a / DR-010 (RC-09): Invite-only sign-up.
 * Allows registration only with a verified open group invitation, or when the
 * database contains zero users (first-account bootstrap).
 */
export function canRegister(input: CanRegisterInput): CanRegisterDecision {
  if (input.hasValidInvitation || input.isFirstUser) {
    return { allowed: true };
  }
  return {
    allowed: false,
    code: 'FORBIDDEN',
    reason: 'Billo is invite-only. Ask a friend for an invitation link to create an account.',
  };
}
