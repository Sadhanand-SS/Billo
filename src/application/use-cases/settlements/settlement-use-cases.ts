import { type ActionResult, fail } from '@/application/errors';
import type {
  AuthProviderPort,
  ClockPort,
  IdGeneratorPort,
  LoggerPort,
} from '@/application/ports/auth';
import type {
  SettlementItem,
  SettlementRepositoryPort,
} from '@/application/ports/settlements';
import { isValidCalendarDateString, todayIstDateString } from '@/domain/expenses/date-ist';
import { MAX_EXPENSE_PAISE, formatINR } from '@/domain/money/paise';

export type SettlementUseCaseDeps = {
  authProvider: AuthProviderPort;
  settlementRepo: SettlementRepositoryPort;
  clock: ClockPort;
  ids: IdGeneratorPort;
  logger: LoggerPort;
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createSettlementUseCases(deps: SettlementUseCaseDeps) {
  return {
    async createSettlement(input: {
      groupId: string;
      fromUserId: string;
      toUserId: string;
      amountPaise: number;
      settledOn: string;
      note?: string;
      idempotencyKey: string;
      confirmDuplicate?: boolean;
      headers: Headers;
    }): Promise<ActionResult<{ id: string; replayed: boolean }>> {
      const requestId = deps.ids.nextId();
      const now = deps.clock.now();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to record a settlement.');
      }

      if (!UUID_REGEX.test(input.groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      if (!UUID_REGEX.test(input.idempotencyKey)) {
        return fail('VALIDATION_FAILED', 'Missing or invalid submission key. Refresh and try again.');
      }

      if (input.fromUserId === input.toUserId) {
        return fail('SAME_PARTY', 'Payer and recipient must be different members.');
      }

      if (
        !Number.isSafeInteger(input.amountPaise) ||
        input.amountPaise < 1 ||
        input.amountPaise > MAX_EXPENSE_PAISE
      ) {
        return fail(
          'VALIDATION_FAILED',
          `Enter a valid amount between ₹0.01 and ${formatINR(MAX_EXPENSE_PAISE)}.`,
          { amount: `Amount must be between ₹0.01 and ${formatINR(MAX_EXPENSE_PAISE)}.` },
        );
      }

      const settledOn = input.settledOn.trim();
      if (!isValidCalendarDateString(settledOn)) {
        return fail('VALIDATION_FAILED', 'Enter a valid settlement date.', {
          settledOn: 'Enter a valid calendar date.',
        });
      }
      if (settledOn > todayIstDateString(now)) {
        return fail(
          'VALIDATION_FAILED',
          'Future-dated settlements are not allowed. Choose today or an earlier date.',
          { settledOn: 'Future-dated settlements are not allowed.' },
        );
      }

      const trimmedNote = input.note?.trim() ?? '';
      if (trimmedNote.length > 140) {
        return fail('VALIDATION_FAILED', 'Note must be 140 characters or less.', {
          note: 'Keep notes to 140 characters or fewer.',
        });
      }

      const result = await deps.settlementRepo.createSettlement({
        groupId: input.groupId,
        actorUserId: session.user.id,
        fromUserId: input.fromUserId,
        toUserId: input.toUserId,
        amountPaise: input.amountPaise,
        settledOn,
        note: trimmedNote.length > 0 ? trimmedNote : null,
        idempotencyKey: input.idempotencyKey,
        confirmDuplicate: Boolean(input.confirmDuplicate),
        now,
        requestId,
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'SETTLEMENT_CREATE',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },

    async voidSettlement(input: {
      groupId: string;
      settlementId: string;
      voidReason: string;
      headers: Headers;
    }): Promise<ActionResult<{ id: string }>> {
      const requestId = deps.ids.nextId();
      const now = deps.clock.now();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to void a settlement.');
      }

      if (!UUID_REGEX.test(input.groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }
      if (!UUID_REGEX.test(input.settlementId)) {
        return fail('VALIDATION_FAILED', 'Invalid settlement identifier.');
      }

      const reason = input.voidReason.trim();
      if (reason.length < 1 || reason.length > 140) {
        return fail('VALIDATION_FAILED', 'Please provide a void reason (1–140 characters).', {
          voidReason: 'Enter a short reason (1–140 characters).',
        });
      }

      const result = await deps.settlementRepo.voidSettlement({
        groupId: input.groupId,
        settlementId: input.settlementId,
        actorUserId: session.user.id,
        voidReason: reason,
        now,
        requestId,
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'SETTLEMENT_VOID',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },

    async listSettlements(
      groupId: string,
      headers: Headers,
    ): Promise<ActionResult<SettlementItem[]>> {
      const session = await deps.authProvider.getSession(headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to view settlements.');
      }

      if (!UUID_REGEX.test(groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      return deps.settlementRepo.listSettlements(groupId, session.user.id);
    },
  };
}
