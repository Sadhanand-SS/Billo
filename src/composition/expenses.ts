import { createExpenseUseCases } from '@/application/use-cases/expenses/expense-use-cases';
import { requestCachedAuthProvider } from '@/composition/auth-provider';
import { PrismaExpenseRepository } from '@/infrastructure/expenses/prisma-expense-repo';
import { StructuredJsonLogger, SystemClock, UuidGenerator } from '@/infrastructure/logging/json-logger';

const expenseRepo = new PrismaExpenseRepository();
const clock = new SystemClock();
const ids = new UuidGenerator();
const logger = new StructuredJsonLogger();

export const expenseUseCases = createExpenseUseCases({
  authProvider: requestCachedAuthProvider,
  expenseRepo,
  clock,
  ids,
  logger,
});
