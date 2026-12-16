'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import type { ZodError, z } from 'zod';
import { type ActionResult, fail, ok } from '@/application/errors';
import type { ExpenseAuditSnapshot, ExpenseMutationOutcome } from '@/application/ports/expenses';
import { expenseUseCases } from '@/composition/expenses';
import type { ExpenseCategoryValue } from '@/domain/expenses/categories';
import { type Paise, parseExpenseAmountInput, parseRupeeInput } from '@/domain/money/paise';
import {
  type SplitInput,
  type SplitMethodValue,
  parsePercentageInputToBp,
} from '@/domain/splits/split-engine';
import {
  clearAllExpensesSchema,
  createExpenseSchema,
  deleteExpenseSchema,
  groupExpensesBulkSchema,
  listExpensesFilterSchema,
  splitPayloadSchema,
  unarchiveExpenseSchema,
  updateExpenseSchema,
} from './schemas';

function zodFieldErrors(error: ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === 'string' && !fields[key]) {
      fields[key] = issue.message;
    }
  }
  return fields;
}

export type SerializedExpenseItem = {
  id: string;
  groupId: string;
  payerUserId: string;
  payerName: string;
  amountPaise: number;
  expenseDate: string;
  category: ExpenseCategoryValue;
  description: string;
  splitMethod: SplitMethodValue;
  version: number;
  createdBy: string;
  createdAt: string;
  archivedAt: string | null;
  splits: Array<{
    userId: string;
    userName: string;
    sharePaise: number;
    inputPaise: number | null;
    inputBp: number | null;
  }>;
};

export type SerializedExpenseList = {
  expenses: SerializedExpenseItem[];
  totalPaise: number;
  archivedExpenses: SerializedExpenseItem[];
  archivedTotalPaise: number;
};

export type SerializedExpenseAuditEntry = {
  id: string;
  occurredAt: string;
  action:
    | 'EXPENSE_CREATED'
    | 'EXPENSE_UPDATED'
    | 'EXPENSE_DELETED'
    | 'EXPENSES_ARCHIVED'
    | 'EXPENSES_RESTORED';
  actorUserId: string;
  actorName: string;
  before: ExpenseAuditSnapshot | null;
  after: ExpenseAuditSnapshot | null;
  netDelta: Record<string, number>;
  memberNames: Record<string, string>;
};

function parseAmountAndSplit(
  amountText: string,
  split: z.infer<typeof splitPayloadSchema>,
): ActionResult<{ amountPaise: Paise; splitInput: SplitInput }> {
  const amountParsed = parseExpenseAmountInput(amountText);
  if (!amountParsed.ok) {
    return fail('VALIDATION_FAILED', amountParsed.message, {
      amount: amountParsed.message,
    });
  }

  if (split.method === 'EQUAL') {
    return ok({
      amountPaise: amountParsed.value,
      splitInput: {
        method: 'EQUAL',
        participantUserIds: split.participantUserIds,
      },
    });
  }

  if (split.method === 'EXACT') {
    const entries: Array<{ userId: string; amountPaise: number }> = [];
    for (const row of split.entries) {
      const share = parseRupeeInput(row.amountText);
      if (!share.ok) {
        return fail('VALIDATION_FAILED', share.message, { split: share.message });
      }
      entries.push({ userId: row.userId, amountPaise: share.value });
    }
    return ok({
      amountPaise: amountParsed.value,
      splitInput: { method: 'EXACT', entries },
    });
  }

  const entries: Array<{ userId: string; basisPoints: number }> = [];
  for (const row of split.entries) {
    const bp = parsePercentageInputToBp(row.percentText);
    if (!bp.ok) {
      return fail('VALIDATION_FAILED', bp.message, { split: bp.message });
    }
    entries.push({ userId: row.userId, basisPoints: bp.basisPoints });
  }
  return ok({
    amountPaise: amountParsed.value,
    splitInput: { method: 'PERCENTAGE', entries },
  });
}

function revalidateExpensePaths(groupId: string) {
  revalidatePath(`/groups/${groupId}`);
  revalidatePath('/groups');
  revalidatePath('/dashboard');
  revalidatePath('/activity');
}

export async function createExpenseAction(
  rawInput: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = createExpenseSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Check the highlighted fields.', zodFieldErrors(parsed.error));
  }

  const normalized = parseAmountAndSplit(parsed.data.amountText, parsed.data.split);
  if (!normalized.ok) {
    return normalized;
  }

  try {
    const res = await expenseUseCases.createExpense({
      groupId: parsed.data.groupId,
      payerUserId: parsed.data.payerUserId,
      amountPaise: normalized.data.amountPaise,
      expenseDate: parsed.data.expenseDate,
      category: parsed.data.category,
      description: parsed.data.description,
      split: normalized.data.splitInput,
      headers: await headers(),
    });
    if (res.ok) {
      revalidateExpensePaths(parsed.data.groupId);
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not save the expense right now. Try again.');
  }
}

export async function updateExpenseAction(
  rawInput: unknown,
): Promise<ActionResult<ExpenseMutationOutcome>> {
  const parsed = updateExpenseSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Check the highlighted fields.', zodFieldErrors(parsed.error));
  }

  const normalized = parseAmountAndSplit(parsed.data.amountText, parsed.data.split);
  if (!normalized.ok) {
    return normalized;
  }

  try {
    const res = await expenseUseCases.updateExpense({
      groupId: parsed.data.groupId,
      expenseId: parsed.data.expenseId,
      expectedVersion: parsed.data.expectedVersion,
      payerUserId: parsed.data.payerUserId,
      amountPaise: normalized.data.amountPaise,
      expenseDate: parsed.data.expenseDate,
      category: parsed.data.category,
      description: parsed.data.description,
      split: normalized.data.splitInput,
      headers: await headers(),
    });
    if (res.ok) {
      revalidateExpensePaths(parsed.data.groupId);
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not update the expense right now. Try again.');
  }
}

export async function deleteExpenseAction(
  rawInput: unknown,
): Promise<ActionResult<ExpenseMutationOutcome>> {
  const parsed = deleteExpenseSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Invalid delete request.');
  }

  try {
    const res = await expenseUseCases.deleteExpense({
      groupId: parsed.data.groupId,
      expenseId: parsed.data.expenseId,
      expectedVersion: parsed.data.expectedVersion,
      headers: await headers(),
    });
    if (res.ok) {
      revalidateExpensePaths(parsed.data.groupId);
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not delete the expense right now. Try again.');
  }
}

export async function getExpenseHistoryAction(
  groupId: string,
  expenseId: string,
): Promise<ActionResult<SerializedExpenseAuditEntry[]>> {
  try {
    const res = await expenseUseCases.getExpenseHistory({
      groupId,
      expenseId,
      headers: await headers(),
    });
    if (!res.ok) {
      return res;
    }
    return ok(
      res.data.map((entry) => ({
        ...entry,
        occurredAt: entry.occurredAt.toISOString(),
      })),
    );
  } catch {
    return fail('INTERNAL', 'Could not load expense history right now.');
  }
}

export async function listExpensesAction(
  rawInput: unknown,
): Promise<ActionResult<SerializedExpenseList>> {
  const parsed = listExpensesFilterSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Invalid filter values.');
  }

  try {
    const res = await expenseUseCases.listExpenses({
      groupId: parsed.data.groupId,
      filter: {
        fromDate: parsed.data.fromDate || undefined,
        toDate: parsed.data.toDate || undefined,
        category: parsed.data.category,
        memberUserId: parsed.data.memberUserId || undefined,
      },
      headers: await headers(),
    });
    if (!res.ok) {
      return res;
    }
    return ok({
      totalPaise: res.data.totalPaise,
      expenses: res.data.expenses.map((e) => ({
        ...e,
        createdAt: e.createdAt.toISOString(),
        archivedAt: e.archivedAt ? e.archivedAt.toISOString() : null,
      })),
      archivedTotalPaise: res.data.archivedTotalPaise,
      archivedExpenses: res.data.archivedExpenses.map((e) => ({
        ...e,
        createdAt: e.createdAt.toISOString(),
        archivedAt: e.archivedAt ? e.archivedAt.toISOString() : null,
      })),
    });
  } catch {
    return fail('INTERNAL', 'Could not load expenses right now.');
  }
}

export async function archiveAllExpensesAction(
  rawInput: unknown,
): Promise<ActionResult<{ archivedCount: number; archivedSettlementCount: number }>> {
  const parsed = groupExpensesBulkSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Invalid group.');
  }
  try {
    const res = await expenseUseCases.archiveAllExpenses({
      groupId: parsed.data.groupId,
      headers: await headers(),
    });
    if (res.ok) {
      revalidateExpensePaths(parsed.data.groupId);
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not archive expenses right now.');
  }
}

export async function unarchiveExpenseAction(
  rawInput: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = unarchiveExpenseSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Invalid restore request.');
  }
  try {
    const res = await expenseUseCases.unarchiveExpense({
      groupId: parsed.data.groupId,
      expenseId: parsed.data.expenseId,
      headers: await headers(),
    });
    if (res.ok) {
      revalidateExpensePaths(parsed.data.groupId);
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not restore this expense right now.');
  }
}

export async function unarchiveAllExpensesAction(rawInput: unknown): Promise<
  ActionResult<{
    restoredCount: number;
    restoredSettlementCount: number;
    voidedOrphanedSettlementCount: number;
  }>
> {
  const parsed = groupExpensesBulkSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Invalid group.');
  }
  try {
    const res = await expenseUseCases.unarchiveAllExpenses({
      groupId: parsed.data.groupId,
      headers: await headers(),
    });
    if (res.ok) {
      revalidateExpensePaths(parsed.data.groupId);
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not restore archived expenses right now.');
  }
}

export async function clearAllExpensesAction(
  rawInput: unknown,
): Promise<
  ActionResult<{ clearedCount: number; voidedSettlementCount: number; netDelta: Record<string, number> }>
> {
  const parsed = clearAllExpensesSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Invalid clear-all request.');
  }
  try {
    const res = await expenseUseCases.clearAllExpenses({
      groupId: parsed.data.groupId,
      expected: parsed.data.expected,
      headers: await headers(),
    });
    if (res.ok) {
      revalidateExpensePaths(parsed.data.groupId);
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not clear expenses right now.');
  }
}
