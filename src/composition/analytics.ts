import { createAnalyticsUseCases } from '@/application/use-cases/analytics/analytics-use-cases';
import { requestCachedAuthProvider } from '@/composition/auth-provider';
import { PrismaAnalyticsRepository } from '@/infrastructure/analytics/prisma-analytics-repo';
import { SystemClock } from '@/infrastructure/logging/json-logger';

const analyticsRepo = new PrismaAnalyticsRepository();
const clock = new SystemClock();

export const analyticsUseCases = createAnalyticsUseCases({
  authProvider: requestCachedAuthProvider,
  analyticsRepo,
  clock,
});
