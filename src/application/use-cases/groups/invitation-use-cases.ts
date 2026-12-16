import { type ActionResult, fail, ok } from '@/application/errors';
import type {
  AuthProviderPort,
  ClockPort,
  IdGeneratorPort,
  LoggerPort,
  RateLimitPort,
  TokenCryptoPort,
} from '@/application/ports/auth';
import type { InvitationRepositoryPort } from '@/application/ports/groups';
import {
  INVITATION_DEFAULT_EXPIRY_DAYS,
  INVITATION_DEFAULT_MAX_USES,
  INVITATION_LOOKUP_RATE_LIMIT,
  INVITATION_MAX_EXPIRY_DAYS,
  INVITATION_MAX_MAX_USES,
  INVITATION_MIN_EXPIRY_DAYS,
  INVITATION_MIN_MAX_USES,
  type InvitationState,
  deriveInvitationState,
} from '@/domain/invitations/invitation-state';

export type InvitationUseCaseDeps = {
  authProvider: AuthProviderPort;
  invitationRepo: InvitationRepositoryPort;
  rateLimiter: RateLimitPort;
  crypto: TokenCryptoPort;
  clock: ClockPort;
  ids: IdGeneratorPort;
  logger: LoggerPort;
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;

export type InvitationPreviewResult = {
  groupId: string;
  groupName: string;
  inviterName: string;
  expiresAt: string;
  maxUses: number;
  useCount: number;
  state: InvitationState;
  groupArchived: boolean;
};

export function createInvitationUseCases(deps: InvitationUseCaseDeps) {
  return {
    async createInvitation(input: {
      groupId: string;
      maxUses?: number;
      expiryDays?: number;
      headers: Headers;
    }): Promise<
      ActionResult<{
        id: string;
        invitePath: string;
        expiresAt: string;
        maxUses: number;
      }>
    > {
      const requestId = deps.ids.nextId();
      const now = deps.clock.now();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to create an invitation.');
      }
      if (!UUID_REGEX.test(input.groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const maxUses = input.maxUses ?? INVITATION_DEFAULT_MAX_USES;
      if (
        !Number.isInteger(maxUses) ||
        maxUses < INVITATION_MIN_MAX_USES ||
        maxUses > INVITATION_MAX_MAX_USES
      ) {
        return fail(
          'VALIDATION_FAILED',
          `Max uses must be between ${INVITATION_MIN_MAX_USES} and ${INVITATION_MAX_MAX_USES}.`,
          { maxUses: `Choose between ${INVITATION_MIN_MAX_USES} and ${INVITATION_MAX_MAX_USES} uses.` },
        );
      }

      const expiryDays = input.expiryDays ?? INVITATION_DEFAULT_EXPIRY_DAYS;
      if (
        !Number.isInteger(expiryDays) ||
        expiryDays < INVITATION_MIN_EXPIRY_DAYS ||
        expiryDays > INVITATION_MAX_EXPIRY_DAYS
      ) {
        return fail(
          'VALIDATION_FAILED',
          `Expiry must be between ${INVITATION_MIN_EXPIRY_DAYS} and ${INVITATION_MAX_EXPIRY_DAYS} days.`,
          { expiryDays: `Choose between ${INVITATION_MIN_EXPIRY_DAYS} and ${INVITATION_MAX_EXPIRY_DAYS} days.` },
        );
      }

      const rawToken = deps.crypto.generateOpaqueToken();
      const tokenHash = deps.crypto.sha256Hex(rawToken);
      const expiresAt = new Date(now.getTime() + expiryDays * DAY_MS);

      const result = await deps.invitationRepo.createInvitation({
        groupId: input.groupId,
        actorUserId: session.user.id,
        tokenHash,
        expiresAt,
        maxUses,
        inviteeEmail: null,
        requestId,
        now,
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'INVITATION_CREATE',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      if (!result.ok) {
        return result;
      }

      return ok({
        id: result.data.id,
        invitePath: `/invite/${encodeURIComponent(rawToken)}`,
        expiresAt: result.data.expiresAt.toISOString(),
        maxUses: result.data.maxUses,
      });
    },

    async revokeInvitation(input: {
      groupId: string;
      invitationId: string;
      headers: Headers;
    }): Promise<ActionResult<{ revoked: true }>> {
      const requestId = deps.ids.nextId();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in first.');
      }
      if (!UUID_REGEX.test(input.groupId) || !UUID_REGEX.test(input.invitationId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const result = await deps.invitationRepo.revokeInvitation({
        groupId: input.groupId,
        invitationId: input.invitationId,
        actorUserId: session.user.id,
        requestId,
        now: deps.clock.now(),
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'INVITATION_REVOKE',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },

    async lookupInvitation(input: {
      rawToken: string;
      clientIp: string;
    }): Promise<ActionResult<InvitationPreviewResult>> {
      const now = deps.clock.now();
      const limit = await deps.rateLimiter.consume(
        `invite-lookup:ip:${input.clientIp}`,
        INVITATION_LOOKUP_RATE_LIMIT.max,
        INVITATION_LOOKUP_RATE_LIMIT.windowMs,
        now,
      );
      if (!limit.allowed) {
        return fail('RATE_LIMITED', 'Too many invitation checks. Try again in a few minutes.');
      }

      const trimmed = input.rawToken.trim();
      if (trimmed.length < 16) {
        return fail('INVITATION_INVALID', 'This invitation link is invalid, expired, or has been revoked.');
      }

      const tokenHash = deps.crypto.sha256Hex(trimmed);
      const preview = await deps.invitationRepo.findByTokenHash(tokenHash);
      if (!preview) {
        return fail('INVITATION_INVALID', 'This invitation link is invalid, expired, or has been revoked.');
      }

      const state = deriveInvitationState(preview, now);
      return ok({
        groupId: preview.groupId,
        groupName: preview.groupName,
        inviterName: preview.inviterName,
        expiresAt: preview.expiresAt.toISOString(),
        maxUses: preview.maxUses,
        useCount: preview.useCount,
        state,
        groupArchived: preview.groupArchivedAt !== null,
      });
    },

    async acceptInvitation(input: {
      rawToken: string;
      headers: Headers;
    }): Promise<ActionResult<{ groupId: string; groupName: string }>> {
      const requestId = deps.ids.nextId();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in or create an account to accept this invitation.');
      }

      const trimmed = input.rawToken.trim();
      if (trimmed.length < 16) {
        return fail('INVITATION_INVALID', 'This invitation link is invalid, expired, or has been revoked.');
      }

      const tokenHash = deps.crypto.sha256Hex(trimmed);
      const result = await deps.invitationRepo.acceptInvitation({
        tokenHash,
        actorUserId: session.user.id,
        requestId,
        now: deps.clock.now(),
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'INVITATION_ACCEPT',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },

    async declineInvitation(input: {
      rawToken: string;
      headers: Headers;
    }): Promise<ActionResult<{ declined: true }>> {
      const requestId = deps.ids.nextId();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in first to respond to this invitation.');
      }

      const trimmed = input.rawToken.trim();
      if (trimmed.length < 16) {
        return fail('INVITATION_INVALID', 'This invitation link is invalid, expired, or has been revoked.');
      }

      const tokenHash = deps.crypto.sha256Hex(trimmed);
      const result = await deps.invitationRepo.declineInvitation({
        tokenHash,
        actorUserId: session.user.id,
        requestId,
        now: deps.clock.now(),
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'INVITATION_DECLINE',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },
  };
}
