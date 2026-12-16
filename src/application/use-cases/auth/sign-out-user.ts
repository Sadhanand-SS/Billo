import { type ActionResult, fail, ok } from '@/application/errors';
import type { AuthProviderPort, IdGeneratorPort, LoggerPort } from '@/application/ports/auth';

export type SignOutDeps = {
  authProvider: AuthProviderPort;
  ids: IdGeneratorPort;
  logger: LoggerPort;
};

export function createSignOutUseCase(deps: SignOutDeps) {
  return {
    async signOutCurrent(headers: Headers): Promise<ActionResult<{ signedOut: true }>> {
      const requestId = deps.ids.nextId();
      const session = await deps.authProvider.getSession(headers);
      await deps.authProvider.signOutCurrent(headers);
      deps.logger.info({
        requestId,
        userId: session?.user.id ?? null,
        action: 'AUTH_SIGN_OUT',
        outcome: 'ok',
      });
      return ok({ signedOut: true });
    },

    async signOutAllSessions(headers: Headers): Promise<ActionResult<{ revokedAll: true }>> {
      const requestId = deps.ids.nextId();
      const session = await deps.authProvider.getSession(headers);
      if (!session) {
        deps.logger.info({
          requestId,
          action: 'AUTH_SIGN_OUT_ALL',
          outcome: 'rejected',
          errorCode: 'UNAUTHENTICATED',
        });
        return fail('UNAUTHENTICATED', 'Sign in to manage your sessions.');
      }
      await deps.authProvider.revokeAllSessions(headers);
      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'AUTH_SIGN_OUT_ALL',
        outcome: 'ok',
      });
      return ok({ revokedAll: true });
    },
  };
}
