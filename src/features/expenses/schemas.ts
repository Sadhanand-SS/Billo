import { z } from 'zod';
import { EXPENSE_CATEGORIES } from '@/domain/expenses/categories';

export const splitPayloadSchema = z.discriminatedUnion('method', [
  z.object({
    method: z.literal('EQUAL'),
    participantUserIds: z.array(z.string().min(1)).min(1, 'Select at least one participant.'),
  }),
  z.object({
    method: z.literal('EXACT'),
    entries: z
      .array(
        z.object({
          userId: z.string().min(1),
          amountText: z.string().trim().min(1, 'Enter an amount for every participant.'),
        }),
      )
      .min(1, 'Select at least one participant.'),
  }),
  z.object({
    method: z.literal('PERCENTAGE'),
    entries: z
      .array(
        z.object({
          userId: z.string().min(1),
          percentText: z.string().trim().min(1, 'Enter a percentage for every participant.'),
        }),
      )
      .min(1, 'Select at least one participant.'),
  }),
]);

export const createExpenseSchema = z.object({
  groupId: z.string().uuid('Invalid group.'),
  description: z
    .string()
    .trim()
    .min(1, 'Enter a description.')
    .max(140, 'Description must be 140 characters or fewer.'),
  amountText: z.string().trim().min(1, 'Enter an amount in ₹.'),
  payerUserId: z.string().min(1, 'Select who paid.'),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a valid date.'),
  category: z.enum(EXPENSE_CATEGORIES),
  split: splitPayloadSchema,
});

export const updateExpenseSchema = createExpenseSchema.extend({
  expenseId: z.string().uuid('Invalid expense.'),
  expectedVersion: z.number().int().min(1),
});

export const deleteExpenseSchema = z.object({
  groupId: z.string().uuid('Invalid group.'),
  expenseId: z.string().uuid('Invalid expense.'),
  expectedVersion: z.number().int().min(1),
});

export const listExpensesFilterSchema = z.object({
  groupId: z.string().uuid('Invalid group.'),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  category: z.enum(EXPENSE_CATEGORIES).optional(),
  memberUserId: z.string().optional(),
});

export const groupExpensesBulkSchema = z.object({
  groupId: z.string().uuid('Invalid group.'),
});

export const clearAllExpensesSchema = z.object({
  groupId: z.string().uuid('Invalid group.'),
  expected: z.object({
    activeExpenses: z.number().int().min(0),
    liveSettlements: z.number().int().min(0),
  }),
});

export const unarchiveExpenseSchema = z.object({
  groupId: z.string().uuid('Invalid group.'),
  expenseId: z.string().uuid('Invalid expense.'),
});
