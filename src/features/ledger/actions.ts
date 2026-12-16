'use server';

import { headers } from 'next/headers';
import { z } from 'zod';
import { type ActionResult, fail } from '@/application/errors';
import { ledgerUseCases } from '@/composition/ledger';

const groupIdSchema = z.string().uuid();

export async function getGroupLatestAuditIdAction(
  groupId: string,
): Promise<ActionResult<{ latestAuditId: string }>> {
  const parsed = groupIdSchema.safeParse(groupId);
  if (!parsed.success) {
    return fail('NOT_A_MEMBER', "This group isn't available to you.");
  }
  try {
    return await ledgerUseCases.getLatestGroupAuditId(parsed.data, await headers());
  } catch {
    return fail('INTERNAL', 'Could not check for group updates.');
  }
}

export async function getDashboardLatestAuditIdAction(): Promise<
  ActionResult<{ latestAuditId: string }>
> {
  try {
    return await ledgerUseCases.getLatestUserAuditId(await headers());
  } catch {
    return fail('INTERNAL', 'Could not check for dashboard updates.');
  }
}
