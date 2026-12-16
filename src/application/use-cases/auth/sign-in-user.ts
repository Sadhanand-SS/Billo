import { normalizeEmail } from '@/domain/auth/password-policy';
import { RATE_LIMIT_RULES } from '@/domain/auth/rate-limit-policy';
import { type ActionResult, fail, ok } from '@/application/errors';
import type {
  AuthProviderPort,
  ClockPort,
  IdGeneratorPort,
  LoggerPort,
  RateLimitPort,
} from '@/application/ports/auth';

export type SignInUserDeps = {
  authProvider: AuthProviderPort;
  rateLimiter: RateLimitPort;
  clock: ClockPort;
  ids: IdGeneratorPort;
  logger: LoggerPort;
};

export type SignInUserInput = {
  email: string;
  password: string;
  clientIp: string;
  headers: Headers;
};

export type SignInUserOutput = {
  userId: string;
  name: string;
  email: string;
};

export function createSignInUserUseCase(deps: SignInUserDeps) {
  return async function signInUser(
    input: SignInUserInput,
  ): Promise<ActionResult<SignInUserOutput>> {
    const requestId = deps.ids.nextId();
    const now = deps.clock.now();
    const email = normalizeEmail(input.email);
    const emailKey = `signin:email:${email}`;

    const ipLimit = await deps.rateLimiter.consume(
      `signin:ip:${input.clientIp}`,
      RATE_LIMIT_RULES.signInPerIp.max,
      RATE_LIMIT_RULES.signInPerIp.windowMs,
      now,
    );
    if (!ipLimit.allowed) {
      deps.logger.info({ requestId, action: 'AUTH_SIGN_IN', outcome: 'rejected', errorCode: 'RATE_LIMITED' });
      return fail('RATE_LIMITED', 'Too many sign-in attempts. Wait 15 minutes and try again.');
    }

    // §5.1 AC: The 6th failed sign-in for one email within 15 minutes is refused, even with the right password.
    const emailLimit = await deps.rateLimiter.check(
      emailKey,
      RATE_LIMIT_RULES.signInPerEmail.max,
      RATE_LIMIT_RULES.signInPerEmail.windowMs,
      now,
    );
    if (!emailLimit.allowed) {
      deps.logger.info({ requestId, action: 'AUTH_SIGN_IN', outcome: 'rejected', errorCode: 'RATE_LIMITED' });
      return fail(
        'RATE_LIMITED',
        'Too many failed sign-in attempts for this email. Wait 15 minutes or ask the owner for a reset link.',
      );
    }

    const result = await deps.authProvider.signInWithEmail({
      email,
      password: input.password,
      headers: input.headers,
    });

    if (!result.ok) {
      if (result.reason === 'RATE_LIMITED') {
        deps.logger.info({ requestId, action: 'AUTH_SIGN_IN', outcome: 'rejected', errorCode: 'RATE_LIMITED' });
        return fail('RATE_LIMITED', 'Too many sign-in attempts. Wait 15 minutes and try again.');
      }
      await deps.rateLimiter.consume(
        emailKey,
        RATE_LIMIT_RULES.signInPerEmail.max,
        RATE_LIMIT_RULES.signInPerEmail.windowMs,
        now,
      );
      deps.logger.info({ requestId, action: 'AUTH_SIGN_IN', outcome: 'rejected', errorCode: 'VALIDATION_FAILED' });
      return fail('VALIDATION_FAILED', 'Email or password is incorrect.');
    }

    await deps.rateLimiter.reset(emailKey);
    deps.logger.info({ requestId, userId: result.user.id, action: 'AUTH_SIGN_IN', outcome: 'ok' });
    return ok({
      userId: result.user.id,
      name: result.user.name,
      email: result.user.email,
    });
  };
}
