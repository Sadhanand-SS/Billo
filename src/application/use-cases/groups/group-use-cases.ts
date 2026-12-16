import { type ActionResult, fail } from '@/application/errors';
import type { AuthProviderPort, ClockPort, IdGeneratorPort, LoggerPort } from '@/application/ports/auth';
import type { GroupDetailRecord, GroupRepositoryPort, GroupSummary } from '@/application/ports/groups';
import { canViewGroup } from '@/domain/policies/group-policies';

export type GroupUseCaseDeps = {
  authProvider: AuthProviderPort;
  groupRepo: GroupRepositoryPort;
  clock: ClockPort;
  ids: IdGeneratorPort;
  logger: LoggerPort;
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createGroupUseCases(deps: GroupUseCaseDeps) {
  return {
    async createGroup(input: {
      name: string;
      description?: string | null;
      headers: Headers;
    }): Promise<ActionResult<{ id: string; name: string }>> {
      const requestId = deps.ids.nextId();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to create a group.');
      }

      const name = input.name.trim();
      if (name.length < 1 || name.length > 60) {
        return fail('VALIDATION_FAILED', 'Group name must be 1–60 characters.', {
          name: 'Enter a group name between 1 and 60 characters.',
        });
      }

      const description = input.description ? input.description.trim() || null : null;
      if (description && description.length > 280) {
        return fail('VALIDATION_FAILED', 'Description must be 280 characters or fewer.', {
          description: 'Description must be 280 characters or fewer.',
        });
      }

      const result = await deps.groupRepo.createGroup({
        name,
        description,
        actorUserId: session.user.id,
        requestId,
        now: deps.clock.now(),
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'GROUP_CREATE',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },

    async listMyGroups(headers: Headers): Promise<ActionResult<GroupSummary[]>> {
      const session = await deps.authProvider.getSession(headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to view your groups.');
      }
      const groups = await deps.groupRepo.listGroupsForUser(session.user.id);
      return { ok: true, data: groups };
    },

    async getGroupDetail(groupId: string, headers: Headers): Promise<ActionResult<GroupDetailRecord>> {
      const session = await deps.authProvider.getSession(headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to view this group.');
      }
      if (!UUID_REGEX.test(groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const detail = await deps.groupRepo.getGroupDetail(groupId, session.user.id);
      if (!detail || !canViewGroup(detail.myMembership)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }
      return { ok: true, data: detail };
    },

    async updateGroup(input: {
      groupId: string;
      name: string;
      description?: string | null;
      headers: Headers;
    }): Promise<ActionResult<{ id: string; name: string; description: string | null }>> {
      const requestId = deps.ids.nextId();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in first.');
      }
      if (!UUID_REGEX.test(input.groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const name = input.name.trim();
      if (name.length < 1 || name.length > 60) {
        return fail('VALIDATION_FAILED', 'Group name must be 1–60 characters.', {
          name: 'Enter a group name between 1 and 60 characters.',
        });
      }

      const description = input.description ? input.description.trim() || null : null;
      if (description && description.length > 280) {
        return fail('VALIDATION_FAILED', 'Description must be 280 characters or fewer.', {
          description: 'Description must be 280 characters or fewer.',
        });
      }

      const result = await deps.groupRepo.updateGroup({
        groupId: input.groupId,
        actorUserId: session.user.id,
        name,
        description,
        requestId,
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'GROUP_UPDATE',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },

    async archiveGroup(input: {
      groupId: string;
      headers: Headers;
    }): Promise<ActionResult<{ archivedAt: Date }>> {
      const requestId = deps.ids.nextId();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in first.');
      }
      if (!UUID_REGEX.test(input.groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const result = await deps.groupRepo.archiveGroup({
        groupId: input.groupId,
        actorUserId: session.user.id,
        requestId,
        now: deps.clock.now(),
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'GROUP_ARCHIVE',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },

    async unarchiveGroup(input: {
      groupId: string;
      headers: Headers;
    }): Promise<ActionResult<{ unarchived: true }>> {
      const requestId = deps.ids.nextId();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in first.');
      }
      if (!UUID_REGEX.test(input.groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const result = await deps.groupRepo.unarchiveGroup({
        groupId: input.groupId,
        actorUserId: session.user.id,
        requestId,
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'GROUP_UNARCHIVE',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },

    async transferOwnership(input: {
      groupId: string;
      targetUserId: string;
      headers: Headers;
    }): Promise<ActionResult<{ newOwnerUserId: string }>> {
      const requestId = deps.ids.nextId();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in first.');
      }
      if (!UUID_REGEX.test(input.groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const result = await deps.groupRepo.transferOwnership({
        groupId: input.groupId,
        actorUserId: session.user.id,
        targetUserId: input.targetUserId,
        requestId,
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'GROUP_TRANSFER_OWNERSHIP',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },

    async leaveGroup(input: {
      groupId: string;
      headers: Headers;
    }): Promise<ActionResult<{ left: true }>> {
      const requestId = deps.ids.nextId();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in first.');
      }
      if (!UUID_REGEX.test(input.groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const result = await deps.groupRepo.leaveGroup({
        groupId: input.groupId,
        actorUserId: session.user.id,
        requestId,
        now: deps.clock.now(),
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'GROUP_LEAVE',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },

    async removeMember(input: {
      groupId: string;
      targetUserId: string;
      headers: Headers;
    }): Promise<ActionResult<{ removedUserId: string }>> {
      const requestId = deps.ids.nextId();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in first.');
      }
      if (!UUID_REGEX.test(input.groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const result = await deps.groupRepo.removeMember({
        groupId: input.groupId,
        actorUserId: session.user.id,
        targetUserId: input.targetUserId,
        requestId,
        now: deps.clock.now(),
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'GROUP_REMOVE_MEMBER',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },
  };
}
