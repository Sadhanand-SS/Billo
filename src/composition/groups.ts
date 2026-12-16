import { createGroupUseCases } from '@/application/use-cases/groups/group-use-cases';
import { createInvitationUseCases } from '@/application/use-cases/groups/invitation-use-cases';
import { requestCachedAuthProvider } from '@/composition/auth-provider';
import { PostgresRateLimiter } from '@/infrastructure/auth/rate-limiter';
import { NodeTokenCrypto } from '@/infrastructure/crypto/node-crypto';
import { PrismaGroupRepository } from '@/infrastructure/groups/prisma-group-repo';
import { PrismaInvitationRepository } from '@/infrastructure/groups/prisma-invitation-repo';
import { StructuredJsonLogger, SystemClock, UuidGenerator } from '@/infrastructure/logging/json-logger';

const authProvider = requestCachedAuthProvider;
const groupRepo = new PrismaGroupRepository();
const invitationRepo = new PrismaInvitationRepository();
const rateLimiter = new PostgresRateLimiter();
const tokenCrypto = new NodeTokenCrypto();
const clock = new SystemClock();
const ids = new UuidGenerator();
const logger = new StructuredJsonLogger();

export const groupUseCases = createGroupUseCases({
  authProvider,
  groupRepo,
  clock,
  ids,
  logger,
});

export const invitationUseCases = createInvitationUseCases({
  authProvider,
  invitationRepo,
  rateLimiter,
  crypto: tokenCrypto,
  clock,
  ids,
  logger,
});
