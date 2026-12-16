import { type ActionResult, fail, ok } from '@/application/errors';
import type { AuthProviderPort } from '@/application/ports/auth';
import type {
  DashboardPositionSummary,
  GroupLedgerView,
  LedgerRepositoryPort,
} from '@/application/ports/ledger';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createLedgerUseCases(deps: {
  authProvider: AuthProviderPort;
  ledgerRepo: LedgerRepositoryPort;
}) {
  return {
    async getGroupLedger(groupId: string, headers: Headers): Promise<ActionResult<GroupLedgerView>> {
      const session = await deps.authProvider.getSession(headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to view group balances.');
      }
      if (!UUID_REGEX.test(groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }
      return deps.ledgerRepo.getGroupLedger(groupId, session.user.id);
    },

    async getLatestGroupAuditId(
      groupId: string,
      headers: Headers,
    ): Promise<ActionResult<{ latestAuditId: string }>> {
      const session = await deps.authProvider.getSession(headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in first.');
      }
      if (!UUID_REGEX.test(groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }
      return deps.ledgerRepo.getLatestGroupAuditId(groupId, session.user.id);
    },

    async getDashboardPosition(headers: Headers): Promise<ActionResult<DashboardPositionSummary>> {
      const session = await deps.authProvider.getSession(headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to view your dashboard.');
      }
      const summary = await deps.ledgerRepo.getDashboardPosition(session.user.id);
      return ok(summary);
    },

    async getLatestUserAuditId(
      headers: Headers,
    ): Promise<ActionResult<{ latestAuditId: string }>> {
      const session = await deps.authProvider.getSession(headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in first.');
      }
      const latest = await deps.ledgerRepo.getLatestUserAuditId(session.user.id);
      return ok(latest);
    },
  };
}
