export type ErrorCode =
  | 'UNAUTHENTICATED'
  | 'NOT_A_MEMBER'
  | 'FORBIDDEN'
  | 'VALIDATION_FAILED'
  | 'SPLIT_SUM_MISMATCH'
  | 'PERCENT_TOTAL_INVALID'
  | 'SHARE_TOO_SMALL'
  | 'MEMBER_NOT_ACTIVE'
  | 'FORMER_MEMBER_AFFECTED'
  | 'STALE_VERSION'
  | 'EXPENSE_DELETED'
  | 'GROUP_ARCHIVED'
  | 'SETTLEMENT_EXCEEDS_BALANCE'
  | 'SAME_PARTY'
  | 'POSSIBLE_DUPLICATE'
  | 'OUTSTANDING_BALANCE'
  | 'INVITATION_INVALID'
  | 'INVITATION_EXHAUSTED'
  | 'ALREADY_MEMBER'
  | 'RATE_LIMITED'
  | 'INTERNAL';

export type ActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: ErrorCode;
      message: string;
      fieldErrors?: Record<string, string>;
    };

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function fail<T = never>(
  code: ErrorCode,
  message: string,
  fieldErrors?: Record<string, string>,
): ActionResult<T> {
  return fieldErrors ? { ok: false, code, message, fieldErrors } : { ok: false, code, message };
}
