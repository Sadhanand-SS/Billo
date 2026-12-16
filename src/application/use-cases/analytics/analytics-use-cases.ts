import { type ActionResult, fail } from '@/application/errors';
import type { AnalyticsReport, AnalyticsRepositoryPort } from '@/application/ports/analytics';
import type { AuthProviderPort, ClockPort } from '@/application/ports/auth';
import {
  type AnalyticsDatePreset,
  type AnalyticsFilterCriteria,
  resolveAnalyticsDateRange,
} from '@/domain/analytics/analytics';
import { EXPENSE_CATEGORIES, type ExpenseCategoryValue } from '@/domain/expenses/categories';
import { todayIstDateString } from '@/domain/expenses/date-ist';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CATEGORY_SET = new Set<string>(EXPENSE_CATEGORIES);

export function createAnalyticsUseCases(deps: {
  authProvider: AuthProviderPort;
  analyticsRepo: AnalyticsRepositoryPort;
  clock: ClockPort;
}) {
  return {
    async getAnalyticsReport(input: {
      preset?: AnalyticsDatePreset;
      fromDate?: string;
      toDate?: string;
      groupId?: string;
      memberUserIds?: readonly string[];
      categories?: readonly ExpenseCategoryValue[];
      minAmountPaise?: number;
      maxAmountPaise?: number;
      headers: Headers;
    }): Promise<ActionResult<AnalyticsReport>> {
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to view analytics.');
      }

      const groupId = input.groupId?.trim() || undefined;
      if (groupId && !UUID_REGEX.test(groupId)) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const todayIst = todayIstDateString(deps.clock.now());
      const preset = input.preset ?? 'ALL_TIME';
      const range = resolveAnalyticsDateRange(preset, todayIst, input.fromDate, input.toDate);

      const categories = input.categories?.filter((c) => CATEGORY_SET.has(c));
      const criteria: AnalyticsFilterCriteria = {
        groupId,
        fromDate: range.fromDate,
        toDate: range.toDate,
        memberUserIds: input.memberUserIds?.filter((id) => id.trim().length > 0),
        categories: categories && categories.length > 0 ? categories : undefined,
        minAmountPaise: input.minAmountPaise,
        maxAmountPaise: input.maxAmountPaise,
      };

      return deps.analyticsRepo.getAnalyticsReport({
        actorUserId: session.user.id,
        criteria,
        todayIst,
      });
    },
  };
}
