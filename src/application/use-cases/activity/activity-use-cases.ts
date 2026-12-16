import { type ActionResult, fail } from '@/application/errors';
import type { ActivityFeedResult, ActivityRepositoryPort } from '@/application/ports/activity';
import type { AuthProviderPort } from '@/application/ports/auth';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createActivityUseCases(deps: {
  authProvider: AuthProviderPort;
  activityRepo: ActivityRepositoryPort;
}) {
  return {
    async listActivityFeed(input: {
      groupId?: string;
      limit?: number;
      headers: Headers;
    }): Promise<ActionResult<ActivityFeedResult>> {
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to view activity.');
      }

      const groupId = input.groupId?.trim() || undefined;
      if (groupId && !UUID_REGEX.test(groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      return deps.activityRepo.listActivityFeed({
        actorUserId: session.user.id,
        groupId,
        limit: input.limit ?? 60,
      });
    },
  };
}
