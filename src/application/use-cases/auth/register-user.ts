import { canRegister } from '@/domain/policies/can-register';
import { normalizeEmail, validatePasswordLength } from '@/domain/auth/password-policy';
import { RATE_LIMIT_RULES } from '@/domain/auth/rate-limit-policy';
import { extractInviteTokenFromNextPath } from '@/domain/auth/safe-next-path';
import { type ActionResult, fail, ok } from '@/application/errors';
import type {
  AuthProviderPort,
  ClockPort,
  IdGeneratorPort,
  LoggerPort,
  RateLimitPort,
  RegistrationGatePort,
  TokenCryptoPort,
} from '@/application/ports/auth';

export type RegisterUserDeps = {
  authProvider: AuthProviderPort;
  rateLimiter: RateLimitPort;
  registrationGate: RegistrationGatePort;
  tokenCrypto: TokenCryptoPort;
  clock: ClockPort;
  ids: IdGeneratorPort;
  logger: LoggerPort;
};

export type RegisterUserInput = {
  name: string;
  email: string;
  password: string;
  inviteToken?: string | null;
  nextPath?: string | null;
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

    const explicitToken = typeof input.inviteToken === 'string' ? input.inviteToken.trim() : '';
    const rawInviteToken =
      explicitToken.length >= 16 ? explicitToken : extractInviteTokenFromNextPath(input.nextPath);
    const tokenHash = rawInviteToken ? deps.tokenCrypto.sha256Hex(rawInviteToken) : null;
    const hasValidInvitation = tokenHash
      ? await deps.registrationGate.isValidInviteTokenHash(tokenHash, now)
      : false;

    if (!hasValidInvitation) {
      const anyUserExists = await deps.registrationGate.hasAnyUser();
      if (anyUserExists) {
        const denied = canRegister({ hasValidInvitation: false, isFirstUser: false });
        deps.logger.info({ requestId, action: 'AUTH_REGISTER', outcome: 'rejected', errorCode: 'FORBIDDEN' });
        return fail(
          'FORBIDDEN',
          denied.allowed
            ? 'Billo is invite-only.'
            : denied.reason,
        );
      }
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

    const executeSignUp = async (): Promise<ActionResult<RegisterUserOutput>> => {
      const result = await deps.authProvider.signUpWithEmail({
        name,
        email,
        password: input.password,
        headers: input.headers,
      });

      if (!result.ok) {
        if (result.reason === 'RATE_LIMITED') {
          deps.logger.info({ requestId, action: 'AUTH_REGISTER', outcome: 'rejected', errorCode: 'RATE_LIMITED' });
          return fail('RATE_LIMITED', 'Too many sign-up attempts. Try again later.');
        }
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

    if (hasValidInvitation && tokenHash) {
      const decision = canRegister({ hasValidInvitation: true, isFirstUser: false });
      if (!decision.allowed) {
        deps.logger.info({ requestId, action: 'AUTH_REGISTER', outcome: 'rejected', errorCode: 'FORBIDDEN' });
        return fail(decision.code, decision.reason);
      }

      const reservation = await deps.registrationGate.reserveInviteSlot(tokenHash, requestId, now);
      if (!reservation.allowed) {
        deps.logger.info({ requestId, action: 'AUTH_REGISTER', outcome: 'rejected', errorCode: 'FORBIDDEN' });
        return fail(
          'FORBIDDEN',
          'This invitation link is no longer valid or its spots are already reserved.',
        );
      }

      let outcome: ActionResult<RegisterUserOutput>;
      try {
        outcome = await executeSignUp();
      } catch (err) {
        await deps.registrationGate.releaseInviteSlot(
          reservation.invitationId,
          reservation.reservationId,
        );
        throw err;
      }

      if (!outcome.ok) {
        await deps.registrationGate.releaseInviteSlot(
          reservation.invitationId,
          reservation.reservationId,
        );
        return outcome;
      }

      try {
        await deps.registrationGate.bindInviteSlotToUser(
          reservation.invitationId,
          reservation.reservationId,
          outcome.data.userId,
        );
      } catch (err) {
        // Account and session already exist; retain the pending reservation row until TTL or exhaustion.
        deps.logger.error({
          requestId,
          userId: outcome.data.userId,
          action: 'AUTH_REGISTER_BIND_RESERVATION',
          outcome: 'error',
          errorCode: err instanceof Error ? err.name : 'BIND_FAILED',
        });
      }

      return outcome;
    }

    // First-account bootstrap: serialize concurrent callers under a PostgreSQL transaction advisory lock
    return deps.registrationGate.withBootstrapLock(async (isFirstUserLocked) => {
      const decision = canRegister({
        hasValidInvitation: false,
        isFirstUser: isFirstUserLocked,
      });
      if (!decision.allowed) {
        deps.logger.info({ requestId, action: 'AUTH_REGISTER', outcome: 'rejected', errorCode: 'FORBIDDEN' });
        return fail(decision.code, decision.reason);
      }
      return executeSignUp();
    });
  };
}
