'use server';

import { headers } from 'next/headers';
import { type ActionResult, fail } from '@/application/errors';
import type { AnalyticsReport } from '@/application/ports/analytics';
import { analyticsUseCases } from '@/composition/analytics';
import type { AnalyticsDatePreset } from '@/domain/analytics/analytics';
import type { ExpenseCategoryValue } from '@/domain/expenses/categories';
import { parseRupeeInput } from '@/domain/money/paise';

export async function getAnalyticsReportAction(input: {
  preset?: AnalyticsDatePreset;
  fromDate?: string;
  toDate?: string;
  groupId?: string;
  memberUserIds?: string[];
  categories?: ExpenseCategoryValue[];
  minAmountText?: string;
  maxAmountText?: string;
}): Promise<ActionResult<AnalyticsReport>> {
  let minAmountPaise: number | undefined;
  let maxAmountPaise: number | undefined;

  if (input.minAmountText && input.minAmountText.trim().length > 0) {
    const parsed = parseRupeeInput(input.minAmountText);
    if (!parsed.ok) {
      return fail('VALIDATION_FAILED', parsed.message);
    }
    minAmountPaise = parsed.value;
  }
  if (input.maxAmountText && input.maxAmountText.trim().length > 0) {
    const parsed = parseRupeeInput(input.maxAmountText);
    if (!parsed.ok) {
      return fail('VALIDATION_FAILED', parsed.message);
    }
    maxAmountPaise = parsed.value;
  }

  try {
    return await analyticsUseCases.getAnalyticsReport({
      preset: input.preset,
      fromDate: input.fromDate,
      toDate: input.toDate,
      groupId: input.groupId,
      memberUserIds: input.memberUserIds,
      categories: input.categories,
      minAmountPaise,
      maxAmountPaise,
      headers: await headers(),
    });
  } catch {
    return fail('INTERNAL', 'Could not load analytics right now.');
  }
}
