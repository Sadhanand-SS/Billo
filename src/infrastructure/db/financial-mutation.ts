import type { Prisma } from '@prisma/client';
import { type ActionResult, fail, ok } from '@/application/errors';
import {
  type LedgerExpenseInput,
  type LedgerSettlementInput,
  computeNetBalances,
  diffNetBalances,
} from '@/domain/ledger/net-balances';
import type { Paise } from '@/domain/money/paise';
import {
  type MembershipSnapshot,
  requireActiveMember,
} from '@/domain/policies/group-policies';
import { prisma } from '@/infrastructure/db/prisma';
import { LIVE_EXPENSE_WHERE, LIVE_SETTLEMENT_WHERE } from '@/infrastructure/db/live-filters';

export type FinancialAuditPayload = {
  action:
    | 'EXPENSE_CREATED'
    | 'EXPENSE_UPDATED'
    | 'EXPENSE_DELETED'
    | 'EXPENSES_ARCHIVED'
    | 'EXPENSES_RESTORED'
    | 'SETTLEMENT_CREATED'
    | 'SETTLEMENT_VOIDED';
  entityType: 'GROUP' | 'EXPENSE' | 'SETTLEMENT';
  entityId: string;
  before: Prisma.InputJsonValue | null;
  after: Prisma.InputJsonValue | null;
};

export type FinancialWorkResult<T> =
  | { ok: false; result: ActionResult<T> }
  | {
      ok: true;
      data: T;
      buildResult?: (netDelta: Record<string, number>) => T;
      audit: FinancialAuditPayload | null;
    };

/**
 * Loads live expenses and non-void settlements inside an open transaction
 * and derives INV-4-checked net balances per member.
 */
export async function loadLiveGroupNetsInTx(
  tx: Prisma.TransactionClient,
  groupId: string,
): Promise<Map<string, Paise>> {
  const [expenses, settlements]: [LedgerExpenseInput[], LedgerSettlementInput[]] =
    await Promise.all([
      tx.expense.findMany({
        where: { groupId, ...LIVE_EXPENSE_WHERE },
        select: {
          payerUserId: true,
          amountPaise: true,
          splits: {
            select: { userId: true, sharePaise: true },
          },
        },
      }),
      tx.settlement.findMany({
        where: { groupId, ...LIVE_SETTLEMENT_WHERE },
        select: {
          fromUserId: true,
          toUserId: true,
          amountPaise: true,
        },
      }),
    ]);
  return computeNetBalances(expenses, settlements);
}

/**
 * §11.4 Single financial mutation pipeline:
 * lock group row -> verify ACTIVE membership -> verify group not archived ->
 * compute ledger before (live expenses + non-void settlements) -> run work ->
 * recompute ledger after (INV-4) -> write audit_event with netDelta effects (INV-9) -> commit.
 */
export async function runFinancialMutation<T>(params: {
  actorUserId: string;
  groupId: string;
  requestId: string;
  work: (
    tx: Prisma.TransactionClient,
    actor: MembershipSnapshot,
    netsBefore: ReadonlyMap<string, Paise>,
  ) => Promise<FinancialWorkResult<T>>;
}): Promise<ActionResult<T>> {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string; archived_at: Date | null }>>`
      SELECT id, archived_at
      FROM expense_group
      WHERE id = ${params.groupId}::uuid
      FOR UPDATE
    `;
    const group = locked[0];
    if (!group) {
      return fail('NOT_A_MEMBER', "This group isn't available to you.");
    }

    const actorRow = await tx.groupMember.findUnique({
      where: {
        groupId_userId: { groupId: params.groupId, userId: params.actorUserId },
      },
    });
    const activeCheck = requireActiveMember(
      actorRow
        ? {
            groupId: actorRow.groupId,
            userId: actorRow.userId,
            role: actorRow.role,
            status: actorRow.status,
          }
        : null,
    );
    if (!activeCheck.allowed) {
      return fail(activeCheck.code, activeCheck.message);
    }

    if (group.archived_at !== null) {
      return fail('GROUP_ARCHIVED', 'Archived groups are read-only.');
    }

    const netsBefore = await loadLiveGroupNetsInTx(tx, params.groupId);

    const outcome = await params.work(tx, activeCheck.membership, netsBefore);
    if (!outcome.ok) {
      return outcome.result;
    }

    if (outcome.audit !== null) {
      const netsAfter = await loadLiveGroupNetsInTx(tx, params.groupId); // asserts INV-4
      const netDelta = diffNetBalances(netsBefore, netsAfter);

      await tx.auditEvent.create({
        data: {
          groupId: params.groupId,
          actorUserId: params.actorUserId,
          action: outcome.audit.action,
          entityType: outcome.audit.entityType,
          entityId: outcome.audit.entityId,
          ...(outcome.audit.before !== null ? { before: outcome.audit.before } : {}),
          ...(outcome.audit.after !== null ? { after: outcome.audit.after } : {}),
          effects: { netDelta },
          requestId: params.requestId,
        },
      });

      return ok(outcome.buildResult ? outcome.buildResult(netDelta) : outcome.data);
    }

    return ok(outcome.data);
  });
}
