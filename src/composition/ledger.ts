import { createLedgerUseCases } from '@/application/use-cases/ledger/ledger-use-cases';
import { requestCachedAuthProvider } from '@/composition/auth-provider';
import { PrismaLedgerRepository } from '@/infrastructure/ledger/prisma-ledger-repo';

const ledgerRepo = new PrismaLedgerRepository();

export const ledgerUseCases = createLedgerUseCases({
  authProvider: requestCachedAuthProvider,
  ledgerRepo,
});
