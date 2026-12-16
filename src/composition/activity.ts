import { createActivityUseCases } from '@/application/use-cases/activity/activity-use-cases';
import { requestCachedAuthProvider } from '@/composition/auth-provider';
import { PrismaActivityRepository } from '@/infrastructure/activity/prisma-activity-repo';

const activityRepo = new PrismaActivityRepository();

export const activityUseCases = createActivityUseCases({
  authProvider: requestCachedAuthProvider,
  activityRepo,
});
