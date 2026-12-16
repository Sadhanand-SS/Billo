import { type ActionResult, fail } from '@/application/errors';
import type {
  AuthProviderPort,
  ClockPort,
  IdGeneratorPort,
  LoggerPort,
} from '@/application/ports/auth';
import type {
  ClearAllExpectedCounts,
  ExpenseAuditEntry,
  ExpenseMutationOutcome,
  ExpenseRepositoryPort,
  ListExpensesFilter,
  ListExpensesResult,
} from '@/application/ports/expenses';
import { EXPENSE_CATEGORIES, type ExpenseCategoryValue } from '@/domain/expenses/categories';
import { isValidCalendarDateString, validateExpenseDate } from '@/domain/expenses/date-ist';
import { MAX_EXPENSE_PAISE, toPaise } from '@/domain/money/paise';
import { type ComputedSplitRow, type SplitInput, type SplitMethodValue, computeSplit } from '@/domain/splits/split-engine';

export type ExpenseUseCaseDeps = {
  authProvider: AuthProviderPort;
  expenseRepo: ExpenseRepositoryPort;
  clock: ClockPort;
  ids: IdGeneratorPort;
  logger: LoggerPort;
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CATEGORY_SET = new Set<string>(EXPENSE_CATEGORIES);

function validateAndComputeExpense(
  input: {
    amountPaise: number;
    expenseDate: string;
    category: ExpenseCategoryValue;
    description: string;
    split: SplitInput;
  },
  now: Date,
): ActionResult<{
  description: string;
  expenseDate: string;
  method: SplitMethodValue;
  splits: ComputedSplitRow[];
}> {
  const description = input.description.trim();
  if (description.length < 1 || description.length > 140) {
    return fail('VALIDATION_FAILED', 'Description must be 1–140 characters.', {
      description: 'Enter a description between 1 and 140 characters.',
    });
  }

  if (
    !Number.isSafeInteger(input.amountPaise) ||
    input.amountPaise < 1 ||
    input.amountPaise > MAX_EXPENSE_PAISE
  ) {
    return fail('VALIDATION_FAILED', 'Enter a valid amount between ₹0.01 and ₹10,00,000.00.', {
      amount: 'Amount must be between ₹0.01 and ₹10,00,000.00.',
    });
  }

  if (!CATEGORY_SET.has(input.category)) {
    return fail('VALIDATION_FAILED', 'Choose a valid category.', {
      category: 'Choose a valid category.',
    });
  }

  const dateCheck = validateExpenseDate(input.expenseDate, now);
  if (!dateCheck.ok) {
    return fail('VALIDATION_FAILED', dateCheck.message, {
      expenseDate: dateCheck.message,
    });
  }

  const splitResult = computeSplit(toPaise(input.amountPaise), input.split);
  if (!splitResult.ok) {
    return fail(splitResult.code, splitResult.message, {
      split: splitResult.message,
    });
  }

  return {
    ok: true,
    data: {
      description,
      expenseDate: dateCheck.dateStr,
      method: splitResult.method,
      splits: splitResult.splits,
    },
  };
}

export function createExpenseUseCases(deps: ExpenseUseCaseDeps) {
  return {
    async createExpense(input: {
      groupId: string;
      payerUserId: string;
      amountPaise: number;
      expenseDate: string;
      category: ExpenseCategoryValue;
      description: string;
      split: SplitInput;
      headers: Headers;
    }): Promise<ActionResult<{ id: string }>> {
      const requestId = deps.ids.nextId();
      const now = deps.clock.now();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to add an expense.');
      }

      if (!UUID_REGEX.test(input.groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const validated = validateAndComputeExpense(input, now);
      if (!validated.ok) {
        return validated;
      }

      const result = await deps.expenseRepo.createExpense({
        groupId: input.groupId,
        actorUserId: session.user.id,
        payerUserId: input.payerUserId,
        amountPaise: input.amountPaise,
        expenseDate: validated.data.expenseDate,
        category: input.category,
        description: validated.data.description,
        splitMethod: validated.data.method,
        splits: validated.data.splits,
        requestId,
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'EXPENSE_CREATE',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },

    async updateExpense(input: {
      groupId: string;
      expenseId: string;
      expectedVersion: number;
      payerUserId: string;
      amountPaise: number;
      expenseDate: string;
      category: ExpenseCategoryValue;
      description: string;
      split: SplitInput;
      headers: Headers;
    }): Promise<ActionResult<ExpenseMutationOutcome>> {
      const requestId = deps.ids.nextId();
      const now = deps.clock.now();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to edit an expense.');
      }

      if (!UUID_REGEX.test(input.groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }
      if (!UUID_REGEX.test(input.expenseId)) {
        return fail('VALIDATION_FAILED', 'Invalid expense identifier.');
      }
      if (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1) {
        return fail('VALIDATION_FAILED', 'Missing expense version.');
      }

      const validated = validateAndComputeExpense(input, now);
      if (!validated.ok) {
        return validated;
      }

      const result = await deps.expenseRepo.updateExpense({
        groupId: input.groupId,
        expenseId: input.expenseId,
        expectedVersion: input.expectedVersion,
        actorUserId: session.user.id,
        payerUserId: input.payerUserId,
        amountPaise: input.amountPaise,
        expenseDate: validated.data.expenseDate,
        category: input.category,
        description: validated.data.description,
        splitMethod: validated.data.method,
        splits: validated.data.splits,
        requestId,
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'EXPENSE_UPDATE',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },

    async deleteExpense(input: {
      groupId: string;
      expenseId: string;
      expectedVersion: number;
      headers: Headers;
    }): Promise<ActionResult<ExpenseMutationOutcome>> {
      const requestId = deps.ids.nextId();
      const now = deps.clock.now();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to delete an expense.');
      }

      if (!UUID_REGEX.test(input.groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }
      if (!UUID_REGEX.test(input.expenseId)) {
        return fail('VALIDATION_FAILED', 'Invalid expense identifier.');
      }
      if (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1) {
        return fail('VALIDATION_FAILED', 'Missing expense version.');
      }

      const result = await deps.expenseRepo.deleteExpense({
        groupId: input.groupId,
        expenseId: input.expenseId,
        expectedVersion: input.expectedVersion,
        actorUserId: session.user.id,
        now,
        requestId,
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'EXPENSE_DELETE',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },

    async getExpenseHistory(input: {
      groupId: string;
      expenseId: string;
      headers: Headers;
    }): Promise<ActionResult<ExpenseAuditEntry[]>> {
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to view expense history.');
      }
      if (!UUID_REGEX.test(input.groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }
      if (!UUID_REGEX.test(input.expenseId)) {
        return fail('VALIDATION_FAILED', 'Invalid expense identifier.');
      }
      return deps.expenseRepo.getExpenseHistory({
        groupId: input.groupId,
        expenseId: input.expenseId,
        actorUserId: session.user.id,
      });
    },

    async listExpenses(input: {
      groupId: string;
      filter?: ListExpensesFilter;
      headers: Headers;
    }): Promise<ActionResult<ListExpensesResult>> {
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to view expenses.');
      }
      if (!UUID_REGEX.test(input.groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const filter: ListExpensesFilter = {};
      if (input.filter?.fromDate && isValidCalendarDateString(input.filter.fromDate)) {
        filter.fromDate = input.filter.fromDate;
      }
      if (input.filter?.toDate && isValidCalendarDateString(input.filter.toDate)) {
        filter.toDate = input.filter.toDate;
      }
      if (input.filter?.category && CATEGORY_SET.has(input.filter.category)) {
        filter.category = input.filter.category;
      }
      if (input.filter?.memberUserId && input.filter.memberUserId.trim().length > 0) {
        filter.memberUserId = input.filter.memberUserId.trim();
      }

      return deps.expenseRepo.listExpenses({
        groupId: input.groupId,
        actorUserId: session.user.id,
        filter,
      });
    },

    async archiveAllExpenses(input: {
      groupId: string;
      headers: Headers;
    }): Promise<ActionResult<{ archivedCount: number; archivedSettlementCount: number }>> {
      const requestId = deps.ids.nextId();
      const now = deps.clock.now();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to archive expenses.');
      }
      if (!UUID_REGEX.test(input.groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const result = await deps.expenseRepo.archiveAllExpenses({
        groupId: input.groupId,
        actorUserId: session.user.id,
        now,
        requestId,
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'EXPENSE_ARCHIVE_ALL',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },

    async unarchiveExpense(input: {
      groupId: string;
      expenseId: string;
      headers: Headers;
    }): Promise<ActionResult<{ id: string }>> {
      const requestId = deps.ids.nextId();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to restore an expense.');
      }
      if (!UUID_REGEX.test(input.groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }
      if (!UUID_REGEX.test(input.expenseId)) {
        return fail('VALIDATION_FAILED', 'Invalid expense identifier.');
      }

      const result = await deps.expenseRepo.unarchiveExpense({
        groupId: input.groupId,
        expenseId: input.expenseId,
        actorUserId: session.user.id,
        requestId,
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'EXPENSE_RESTORE_ONE',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },

    async unarchiveAllExpenses(input: {
      groupId: string;
      headers: Headers;
    }): Promise<
      ActionResult<{
        restoredCount: number;
        restoredSettlementCount: number;
        voidedOrphanedSettlementCount: number;
      }>
    > {
      const requestId = deps.ids.nextId();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to restore archived expenses.');
      }
      if (!UUID_REGEX.test(input.groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const result = await deps.expenseRepo.unarchiveAllExpenses({
        groupId: input.groupId,
        actorUserId: session.user.id,
        now: deps.clock.now(),
        requestId,
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'EXPENSE_RESTORE_ALL',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },

    async clearAllExpenses(input: {
      groupId: string;
      expected: ClearAllExpectedCounts;
      headers: Headers;
    }): Promise<
      ActionResult<{ clearedCount: number; voidedSettlementCount: number; netDelta: Record<string, number> }>
    > {
      const requestId = deps.ids.nextId();
      const now = deps.clock.now();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to clear expenses.');
      }
      if (!UUID_REGEX.test(input.groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }
      if (
        !Number.isInteger(input.expected.activeExpenses) ||
        input.expected.activeExpenses < 0 ||
        !Number.isInteger(input.expected.liveSettlements) ||
        input.expected.liveSettlements < 0
      ) {
        return fail('VALIDATION_FAILED', 'Invalid expected group counts.');
      }

      const result = await deps.expenseRepo.clearAllExpenses({
        groupId: input.groupId,
        actorUserId: session.user.id,
        expected: input.expected,
        now,
        requestId,
      });

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'EXPENSE_CLEAR_ALL',
        outcome: result.ok ? 'ok' : 'rejected',
        ...(result.ok ? {} : { errorCode: result.code }),
      });

      return result;
    },
  };
}
