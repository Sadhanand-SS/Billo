export type CanRegisterInput = {
  email: string;
  inviteToken?: string | null;
};

export type CanRegisterDecision =
  | { allowed: true }
  | { allowed: false; code: 'FORBIDDEN'; reason: string };

/**
 * OD-4 policy function (DR-001): Open sign-up (`OD-4b`).
 * Kept as a single policy boundary so switching to invite-only (`OD-4a`)
 * in Phase 3 requires changing only this function.
 */
export function canRegister(_input: CanRegisterInput): CanRegisterDecision {
  return { allowed: true };
}
