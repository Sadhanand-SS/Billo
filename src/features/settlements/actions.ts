'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { type ActionResult, fail } from '@/application/errors';
import { settlementUseCases } from '@/composition/settlements';
import { parseExpenseAmountInput } from '@/domain/money/paise';

export type SerializedSettlementItem = {
  id: string;
  groupId: string;
  fromUserId: string;
  fromName: string;
  toUserId: string;
  toName: string;
  amountPaise: number;
  settledOn: string;
  note: string | null;
  createdBy: string;
  createdAt: string;
  voidedAt: string | null;
  voidedBy: string | null;
  voidedByName: string | null;
  voidReason: string | null;
  archivedAt: string | null;
};

export async function createSettlementAction(input: {
  groupId: string;
  fromUserId: string;
  toUserId: string;
  amountText: string;
  settledOn: string;
  note?: string;
  idempotencyKey: string;
  confirmDuplicate?: boolean;
}): Promise<ActionResult<{ id: string; replayed: boolean }>> {
  const parsedAmount = parseExpenseAmountInput(input.amountText);
  if (!parsedAmount.ok) {
    return fail('VALIDATION_FAILED', parsedAmount.message, {
      amount: parsedAmount.message,
    });
  }

  const hdrs = await headers();
  const res = await settlementUseCases.createSettlement({
    groupId: input.groupId,
    fromUserId: input.fromUserId,
    toUserId: input.toUserId,
    amountPaise: parsedAmount.value,
    settledOn: input.settledOn,
    note: input.note,
    idempotencyKey: input.idempotencyKey,
    confirmDuplicate: input.confirmDuplicate,
    headers: hdrs,
  });

  if (res.ok && !res.data.replayed) {
    revalidatePath(`/groups/${input.groupId}`);
    revalidatePath('/dashboard');
    revalidatePath('/activity');
  }
  return res;
}

export async function voidSettlementAction(input: {
  groupId: string;
  settlementId: string;
  voidReason: string;
}): Promise<ActionResult<{ id: string }>> {
  const hdrs = await headers();
  const res = await settlementUseCases.voidSettlement({
    groupId: input.groupId,
    settlementId: input.settlementId,
    voidReason: input.voidReason,
    headers: hdrs,
  });

  if (res.ok) {
    revalidatePath(`/groups/${input.groupId}`);
    revalidatePath('/dashboard');
    revalidatePath('/activity');
  }
  return res;
}
