import type { ActionResult } from '@/application/errors';
import type { ExpenseCategoryValue } from '@/domain/expenses/categories';
import type { ComputedSplitRow, SplitMethodValue } from '@/domain/splits/split-engine';

export type ExpenseSplitDetail = {
  userId: string;
  userName: string;
  sharePaise: number;
  inputPaise: number | null;
  inputBp: number | null;
};

export type ExpenseListItem = {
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
  createdAt: Date;
  archivedAt: Date | null;
  splits: ExpenseSplitDetail[];
};

export type ListExpensesFilter = {
  fromDate?: string;
  toDate?: string;
  category?: ExpenseCategoryValue;
  memberUserId?: string;
};

export type ListExpensesResult = {
  expenses: ExpenseListItem[];
  totalPaise: number;
  archivedExpenses: ExpenseListItem[];
  archivedTotalPaise: number;
};

export type ExpenseMutationOutcome = {
  id: string;
  version: number;
  netDelta: Record<string, number>;
};

export type ExpenseAuditSnapshot = {
  id: string;
  payerUserId?: string;
  payerName?: string;
  amountPaise?: number;
  expenseDate?: string;
  category?: ExpenseCategoryValue;
  description?: string;
  splitMethod?: SplitMethodValue;
  version?: number;
  deletedAt?: string;
  splits?: Array<{
    userId: string;
    userName?: string;
    sharePaise: number;
    inputBp: number | null;
    inputPaise: number | null;
  }>;
};

export type ExpenseAuditEntry = {
  id: string;
  occurredAt: Date;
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

export type ClearAllExpectedCounts = {
  activeExpenses: number;
  liveSettlements: number;
};

export interface ExpenseRepositoryPort {
  createExpense(input: {
    groupId: string;
    actorUserId: string;
    payerUserId: string;
    amountPaise: number;
    expenseDate: string;
    category: ExpenseCategoryValue;
    description: string;
    splitMethod: SplitMethodValue;
    splits: ComputedSplitRow[];
    requestId: string;
  }): Promise<ActionResult<{ id: string }>>;

  updateExpense(input: {
    groupId: string;
    expenseId: string;
    expectedVersion: number;
    actorUserId: string;
    payerUserId: string;
    amountPaise: number;
    expenseDate: string;
    category: ExpenseCategoryValue;
    description: string;
    splitMethod: SplitMethodValue;
    splits: ComputedSplitRow[];
    requestId: string;
  }): Promise<ActionResult<ExpenseMutationOutcome>>;

  deleteExpense(input: {
    groupId: string;
    expenseId: string;
    expectedVersion: number;
    actorUserId: string;
    now: Date;
    requestId: string;
  }): Promise<ActionResult<ExpenseMutationOutcome>>;

  getExpenseHistory(input: {
    groupId: string;
    expenseId: string;
    actorUserId: string;
  }): Promise<ActionResult<ExpenseAuditEntry[]>>;

  listExpenses(input: {
    groupId: string;
    actorUserId: string;
    filter: ListExpensesFilter;
  }): Promise<ActionResult<ListExpensesResult>>;

  archiveAllExpenses(input: {
    groupId: string;
    actorUserId: string;
    now: Date;
    requestId: string;
  }): Promise<ActionResult<{ archivedCount: number; archivedSettlementCount: number }>>;

  unarchiveExpense(input: {
    groupId: string;
    expenseId: string;
    actorUserId: string;
    requestId: string;
  }): Promise<ActionResult<{ id: string }>>;

  unarchiveAllExpenses(input: {
    groupId: string;
    actorUserId: string;
    now: Date;
    requestId: string;
  }): Promise<
    ActionResult<{
      restoredCount: number;
      restoredSettlementCount: number;
      voidedOrphanedSettlementCount: number;
    }>
  >;

  clearAllExpenses(input: {
    groupId: string;
    actorUserId: string;
    expected: ClearAllExpectedCounts;
    now: Date;
    requestId: string;
  }): Promise<
    ActionResult<{ clearedCount: number; voidedSettlementCount: number; netDelta: Record<string, number> }>
  >;
}
