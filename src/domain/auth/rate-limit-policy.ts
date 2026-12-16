export type RateLimitRule = {
  max: number;
  windowMs: number;
};

const MINUTE_MS = 60 * 1000;

/**
 * Rate limit thresholds per §5.1 AC and §13.5.
 */
export const RATE_LIMIT_RULES = {
  signInPerEmail: { max: 5, windowMs: 15 * MINUTE_MS },
  signInPerIp: { max: 20, windowMs: 15 * MINUTE_MS },
  signUpPerIp: { max: 5, windowMs: 60 * MINUTE_MS },
  resetIssuePerIp: { max: 5, windowMs: 60 * MINUTE_MS },
  resetConsumePerIp: { max: 10, windowMs: 15 * MINUTE_MS },
} as const satisfies Record<string, RateLimitRule>;

export const PASSWORD_RESET_TTL_MS = 60 * MINUTE_MS;
