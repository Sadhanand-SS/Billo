import { canRegister } from '@/domain/policies/can-register';
import { normalizeEmail, validatePasswordLength } from '@/domain/auth/password-policy';
import { RATE_LIMIT_RULES } from '@/domain/auth/rate-limit-policy';
import { type ActionResult, fail, ok } from '@/application/errors';
import type {
  AuthProviderPort,
  ClockPort,
  IdGeneratorPort,
  LoggerPort,
  RateLimitPort,
} from '@/application/ports/auth';

export type RegisterUserDeps = {
  authProvider: AuthProviderPort;
  rateLimiter: RateLimitPort;
  clock: ClockPort;
  ids: IdGeneratorPort;
  logger: LoggerPort;
};

export type RegisterUserInput = {
  name: string;
  email: string;
  password: string;
  inviteToken?: string | null;
  clientIp: string;
  headers: Headers;
};

export type RegisterUserOutput = {
  userId: string;
  name: string;
  email: string;
};

export function createRegisterUserUseCase(deps: RegisterUserDeps) {
  return async function registerUser(
    input: RegisterUserInput,
  ): Promise<ActionResult<RegisterUserOutput>> {
    const requestId = deps.ids.nextId();
    const now = deps.clock.now();
    const email = normalizeEmail(input.email);
    const name = input.name.trim();

    const ipLimit = await deps.rateLimiter.consume(
      `signup:ip:${input.clientIp}`,
      RATE_LIMIT_RULES.signUpPerIp.max,
      RATE_LIMIT_RULES.signUpPerIp.windowMs,
      now,
    );
    if (!ipLimit.allowed) {
      deps.logger.info({ requestId, action: 'AUTH_REGISTER', outcome: 'rejected', errorCode: 'RATE_LIMITED' });
      return fail('RATE_LIMITED', 'Too many sign-up attempts from this connection. Try again later.');
    }

    const registrationPolicy = canRegister({ email, inviteToken: input.inviteToken });
    if (!registrationPolicy.allowed) {
      deps.logger.info({ requestId, action: 'AUTH_REGISTER', outcome: 'rejected', errorCode: 'FORBIDDEN' });
      return fail(registrationPolicy.code, registrationPolicy.reason);
    }

    if (name.length < 1 || name.length > 80) {
      return fail('VALIDATION_FAILED', 'Enter your name (1–80 characters).', {
        name: 'Enter a name between 1 and 80 characters.',
      });
    }

    const pwCheck = validatePasswordLength(input.password);
    if (!pwCheck.ok) {
      return fail('VALIDATION_FAILED', pwCheck.reason, { password: pwCheck.reason });
    }

    const result = await deps.authProvider.signUpWithEmail({
      name,
      email,
      password: input.password,
      headers: input.headers,
    });

    if (!result.ok) {
      if (result.reason === 'EMAIL_EXISTS') {
        deps.logger.info({ requestId, action: 'AUTH_REGISTER', outcome: 'rejected', errorCode: 'VALIDATION_FAILED' });
        return fail('VALIDATION_FAILED', 'An account with this email already exists.', {
          email: 'An account with this email already exists.',
        });
      }
      deps.logger.info({ requestId, action: 'AUTH_REGISTER', outcome: 'rejected', errorCode: 'VALIDATION_FAILED' });
      return fail('VALIDATION_FAILED', result.message);
    }

    deps.logger.info({ requestId, userId: result.user.id, action: 'AUTH_REGISTER', outcome: 'ok' });
    return ok({
      userId: result.user.id,
      name: result.user.name,
      email: result.user.email,
    });
  };
}
