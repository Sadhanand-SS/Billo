import { normalizeEmail } from '@/domain/auth/password-policy';
import { PASSWORD_RESET_TTL_MS, RATE_LIMIT_RULES } from '@/domain/auth/rate-limit-policy';
import { isOwnerEmail } from '@/domain/policies/is-owner-email';
import { type ActionResult, fail, ok } from '@/application/errors';
import type {
  AuthProviderPort,
  ClockPort,
  IdGeneratorPort,
  LoggerPort,
  PasswordResetPort,
  RateLimitPort,
  TokenCryptoPort,
} from '@/application/ports/auth';

export type IssuePasswordResetLinkDeps = {
  authProvider: AuthProviderPort;
  passwordResetRepo: PasswordResetPort;
  rateLimiter: RateLimitPort;
  crypto: TokenCryptoPort;
  clock: ClockPort;
  ids: IdGeneratorPort;
  logger: LoggerPort;
  ownerEmail: string | undefined | (() => string | undefined);
};

export type IssuePasswordResetLinkInput = {
  targetEmail: string;
  clientIp: string;
  headers: Headers;
};

export type IssuePasswordResetLinkOutput = {
  resetPath: string;
  expiresAt: string;
  targetName: string;
};

/**
 * OD-8b (DR-002): Owner-issued one-time password reset link shared in chat.
 * Stores only the SHA-256 hash of a 32-byte random token, expiring in 1 hour.
 */
export function createIssuePasswordResetLinkUseCase(deps: IssuePasswordResetLinkDeps) {
  return async function issuePasswordResetLink(
    input: IssuePasswordResetLinkInput,
  ): Promise<ActionResult<IssuePasswordResetLinkOutput>> {
    const requestId = deps.ids.nextId();
    const now = deps.clock.now();

    const session = await deps.authProvider.getSession(input.headers);
    if (!session) {
      deps.logger.info({
        requestId,
        action: 'AUTH_ISSUE_RESET_LINK',
        outcome: 'rejected',
        errorCode: 'UNAUTHENTICATED',
      });
      return fail('UNAUTHENTICATED', 'Sign in first.');
    }

    const configuredOwnerEmail =
      typeof deps.ownerEmail === 'function' ? deps.ownerEmail() : deps.ownerEmail;
    if (!isOwnerEmail(session.user.email, configuredOwnerEmail)) {
      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'AUTH_ISSUE_RESET_LINK',
        outcome: 'rejected',
        errorCode: 'FORBIDDEN',
      });
      return fail('FORBIDDEN', 'Only the Billo owner can issue password reset links.');
    }

    const ipLimit = await deps.rateLimiter.consume(
      `reset-issue:ip:${input.clientIp}`,
      RATE_LIMIT_RULES.resetIssuePerIp.max,
      RATE_LIMIT_RULES.resetIssuePerIp.windowMs,
      now,
    );
    if (!ipLimit.allowed) {
      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'AUTH_ISSUE_RESET_LINK',
        outcome: 'rejected',
        errorCode: 'RATE_LIMITED',
      });
      return fail('RATE_LIMITED', 'Too many reset links issued. Wait an hour and try again.');
    }

    const targetEmail = normalizeEmail(input.targetEmail);
    const targetUser = await deps.passwordResetRepo.findUserByEmail(targetEmail);
    if (!targetUser) {
      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'AUTH_ISSUE_RESET_LINK',
        outcome: 'rejected',
        errorCode: 'VALIDATION_FAILED',
      });
      return fail('VALIDATION_FAILED', 'No account found for that email address.', {
        targetEmail: 'No account found for that email address.',
      });
    }

    const rawToken = deps.crypto.generateOpaqueToken();
    const tokenHash = deps.crypto.sha256Hex(rawToken);
    const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);

    await deps.passwordResetRepo.storeResetTokenHash({
      userId: targetUser.id,
      tokenHash,
      expiresAt,
    });

    deps.logger.info({
      requestId,
      userId: session.user.id,
      action: 'AUTH_ISSUE_RESET_LINK',
      outcome: 'ok',
    });

    return ok({
      resetPath: `/reset-password?token=${encodeURIComponent(rawToken)}`,
      expiresAt: expiresAt.toISOString(),
      targetName: targetUser.name,
    });
  };
}
