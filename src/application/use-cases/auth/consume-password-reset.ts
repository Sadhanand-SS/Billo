import { validatePasswordLength } from '@/domain/auth/password-policy';
import { RATE_LIMIT_RULES } from '@/domain/auth/rate-limit-policy';
import { type ActionResult, fail, ok } from '@/application/errors';
import type {
  ClockPort,
  IdGeneratorPort,
  LoggerPort,
  PasswordHasherPort,
  PasswordResetPort,
  RateLimitPort,
  TokenCryptoPort,
} from '@/application/ports/auth';

export type ConsumePasswordResetDeps = {
  passwordResetRepo: PasswordResetPort;
  passwordHasher: PasswordHasherPort;
  rateLimiter: RateLimitPort;
  crypto: TokenCryptoPort;
  clock: ClockPort;
  ids: IdGeneratorPort;
  logger: LoggerPort;
};

export type ConsumePasswordResetInput = {
  token: string;
  newPassword: string;
  clientIp: string;
};

export function createConsumePasswordResetUseCase(deps: ConsumePasswordResetDeps) {
  return async function consumePasswordReset(
    input: ConsumePasswordResetInput,
  ): Promise<ActionResult<{ reset: true }>> {
    const requestId = deps.ids.nextId();
    const now = deps.clock.now();

    const ipLimit = await deps.rateLimiter.consume(
      `reset-consume:ip:${input.clientIp}`,
      RATE_LIMIT_RULES.resetConsumePerIp.max,
      RATE_LIMIT_RULES.resetConsumePerIp.windowMs,
      now,
    );
    if (!ipLimit.allowed) {
      deps.logger.info({
        requestId,
        action: 'AUTH_CONSUME_RESET',
        outcome: 'rejected',
        errorCode: 'RATE_LIMITED',
      });
      return fail('RATE_LIMITED', 'Too many reset attempts. Wait 15 minutes and try again.');
    }

    const token = input.token.trim();
    if (token.length < 16) {
      return fail('VALIDATION_FAILED', 'This password reset link is invalid or has expired.');
    }

    const pwCheck = validatePasswordLength(input.newPassword);
    if (!pwCheck.ok) {
      return fail('VALIDATION_FAILED', pwCheck.reason, { newPassword: pwCheck.reason });
    }

    const tokenHash = deps.crypto.sha256Hex(token);
    const newPasswordHash = await deps.passwordHasher.hash(input.newPassword);

    const outcome = await deps.passwordResetRepo.consumeResetTokenAndSetPassword({
      tokenHash,
      newPasswordHash,
      now,
    });

    if (!outcome.ok) {
      deps.logger.info({
        requestId,
        action: 'AUTH_CONSUME_RESET',
        outcome: 'rejected',
        errorCode: 'VALIDATION_FAILED',
      });
      return fail(
        'VALIDATION_FAILED',
        'This password reset link is invalid or has expired. Ask the owner for a new link.',
      );
    }

    deps.logger.info({
      requestId,
      userId: outcome.userId,
      action: 'AUTH_CONSUME_RESET',
      outcome: 'ok',
    });
    return ok({ reset: true });
  };
}
