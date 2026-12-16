import { createSettlementUseCases } from '@/application/use-cases/settlements/settlement-use-cases';
import { requestCachedAuthProvider } from '@/composition/auth-provider';
import {
  StructuredJsonLogger,
  SystemClock,
  UuidGenerator,
} from '@/infrastructure/logging/json-logger';
import { PrismaSettlementRepository } from '@/infrastructure/settlements/prisma-settlement-repo';

const settlementRepo = new PrismaSettlementRepository();
const clock = new SystemClock();
const ids = new UuidGenerator();
const logger = new StructuredJsonLogger();

export const settlementUseCases = createSettlementUseCases({
  authProvider: requestCachedAuthProvider,
  settlementRepo,
  clock,
  ids,
  logger,
});
