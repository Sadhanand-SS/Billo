import type { Prisma } from '@prisma/client';
import { type ActionResult, fail, ok } from '@/application/errors';
import type {
  ExpenseAuditEntry,
  ExpenseAuditSnapshot,
  ExpenseMutationOutcome,
  ExpenseRepositoryPort,
  ListExpensesFilter,
  ListExpensesResult,
} from '@/application/ports/expenses';
import {
  canEditExpense,
  checkFormerMemberInvariant,
} from '@/domain/expense-edit/expense-edit-rules';
import type { ExpenseCategoryValue } from '@/domain/expenses/categories';
import { computeNetBalances, diffNetBalances } from '@/domain/ledger/net-balances';
import {
  type MembershipSnapshot,
  canViewGroup,
  requireActiveMember,
} from '@/domain/policies/group-policies';
import type { ComputedSplitRow, SplitMethodValue } from '@/domain/splits/split-engine';
import { safeAggregateToNumber } from '@/infrastructure/db/aggregate';
import { loadLiveGroupNetsInTx, runFinancialMutation } from '@/infrastructure/db/financial-mutation';
import { prisma } from '@/infrastructure/db/prisma';

function dateStringToUtcDate(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

function utcDateToDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function checkActiveParticipants(
  payerUserId: string,
  splits: readonly { userId: string }[],
  activeSet: ReadonlySet<string>,
): { ok: true } | { ok: false; message: string } {
  if (!activeSet.has(payerUserId)) {
    return { ok: false, message: 'The selected payer is not an active member of this group.' };
  }
  for (const s of splits) {
    if (!activeSet.has(s.userId)) {
      return { ok: false, message: 'Every participant must be an active member of this group.' };
    }
  }
  return { ok: true };
}

function buildExpenseAuditSnapshot(params: {
  id: string;
  payerUserId: string;
  amountPaise: number;
  expenseDate: string;
  category: ExpenseCategoryValue;
  description: string;
  splitMethod: SplitMethodValue;
  version: number;
  splits: readonly {
    userId: string;
    sharePaise: number;
    inputBp: number | null;
    inputPaise: number | null;
  }[];
}): Prisma.InputJsonObject {
  return {
    id: params.id,
    payerUserId: params.payerUserId,
    amountPaise: params.amountPaise,
    expenseDate: params.expenseDate,
    category: params.category,
    description: params.description,
    splitMethod: params.splitMethod,
    version: params.version,
    splits: params.splits.map((s) => ({
      userId: s.userId,
      sharePaise: s.sharePaise,
      inputBp: s.inputBp,
      inputPaise: s.inputPaise,
    })),
  };
}

export class PrismaExpenseRepository implements ExpenseRepositoryPort {
  async createExpense(input: {
    groupId: string;
    actorUserId: string;
    payerUserId: string;
    amountPaise: number;
    expenseDate: string;
    category: ExpenseCategoryValue;
    description: string;
    splitMethod: SplitMethodValue;
    splits: ComputedSplitRow[];
    requestId: string;
  }): Promise<ActionResult<{ id: string }>> {
    return runFinancialMutation({
      actorUserId: input.actorUserId,
      groupId: input.groupId,
      requestId: input.requestId,
      work: async (tx) => {
        const activeMembers = await tx.groupMember.findMany({
          where: { groupId: input.groupId, status: 'ACTIVE' },
          select: { userId: true },
        });
        const activeSet = new Set(activeMembers.map((m) => m.userId));

        // INV-7: payer and all participants must be active members at write time
        const activeCheck = checkActiveParticipants(input.payerUserId, input.splits, activeSet);
        if (!activeCheck.ok) {
          return {
            ok: false,
            result: fail('MEMBER_NOT_ACTIVE', activeCheck.message),
          };
        }

        const expense = await tx.expense.create({
          data: {
            groupId: input.groupId,
            payerUserId: input.payerUserId,
            amountPaise: input.amountPaise,
            expenseDate: dateStringToUtcDate(input.expenseDate),
            category: input.category,
            description: input.description,
            splitMethod: input.splitMethod,
            createdBy: input.actorUserId,
          },
        });

        await tx.expenseSplit.createMany({
          data: input.splits.map((s) => ({
            expenseId: expense.id,
            groupId: input.groupId,
            userId: s.userId,
            sharePaise: s.sharePaise,
            inputBp: s.inputBp,
            inputPaise: s.inputPaise,
          })),
        });

        return {
          ok: true,
          data: { id: expense.id },
          audit: {
            action: 'EXPENSE_CREATED',
            entityType: 'EXPENSE',
            entityId: expense.id,
            before: null,
            after: buildExpenseAuditSnapshot({
              id: expense.id,
              payerUserId: input.payerUserId,
              amountPaise: input.amountPaise,
              expenseDate: input.expenseDate,
              category: input.category,
              description: input.description,
              splitMethod: input.splitMethod,
              version: 1,
              splits: input.splits,
            }),
          },
        };
      },
    });
  }

  async updateExpense(input: {
    groupId: string;
    expenseId: string;
    expectedVersion: number;
    actorUserId: string;
    payerUserId: string;
    amountPaise: number;
    expenseDate: string;
    category: ExpenseCategoryValue;
    description: string;
    splitMethod: SplitMethodValue;
    splits: ComputedSplitRow[];
    requestId: string;
  }): Promise<ActionResult<ExpenseMutationOutcome>> {
    return runFinancialMutation({
      actorUserId: input.actorUserId,
      groupId: input.groupId,
      requestId: input.requestId,
      work: async (tx, actor) => {
        const editPolicy = canEditExpense(actor, false);
        if (!editPolicy.allowed) {
          return { ok: false, result: fail(editPolicy.code, editPolicy.message) };
        }

        const existing = await tx.expense.findFirst({
          where: { id: input.expenseId, groupId: input.groupId },
          include: {
            splits: {
              orderBy: { userId: 'asc' },
            },
          },
        });
        if (!existing) {
          return { ok: false, result: fail('VALIDATION_FAILED', 'Expense not found.') };
        }
        if (existing.deletedAt !== null) {
          return {
            ok: false,
            result: fail('EXPENSE_DELETED', 'This expense has already been deleted.'),
          };
        }
        if (existing.version !== input.expectedVersion) {
          return {
            ok: false,
            result: fail(
              'STALE_VERSION',
              'Someone else edited this expense. Reloaded the latest version — review and save again.',
            ),
          };
        }

        const members = await tx.groupMember.findMany({
          where: { groupId: input.groupId },
          include: { user: { select: { name: true } } },
        });
        const activeSet = new Set(members.filter((m) => m.status === 'ACTIVE').map((m) => m.userId));
        const nameById = new Map(members.map((m) => [m.userId, m.user.name]));

        // INV-11 (X5): former members cannot have paid amount or share altered
        const formerCheck = checkFormerMemberInvariant({
          oldExpense: {
            payerUserId: existing.payerUserId,
            amountPaise: existing.amountPaise,
            splits: existing.splits.map((s) => ({ userId: s.userId, sharePaise: s.sharePaise })),
          },
          newExpense: {
            payerUserId: input.payerUserId,
            amountPaise: input.amountPaise,
            splits: input.splits.map((s) => ({ userId: s.userId, sharePaise: s.sharePaise })),
          },
          activeMemberIds: activeSet,
          nameById,
        });
        if (!formerCheck.allowed) {
          return { ok: false, result: fail(formerCheck.code, formerCheck.message) };
        }

        // INV-7: if a former member is kept untouched on an expense, metadata edits are allowed;
        // otherwise payer & participants must be active
        const existingSplitByUser = new Map(existing.splits.map((s) => [s.userId, s.sharePaise]));
        if (!activeSet.has(input.payerUserId) && existing.payerUserId !== input.payerUserId) {
          return {
            ok: false,
            result: fail('MEMBER_NOT_ACTIVE', 'The selected payer is not an active member of this group.'),
          };
        }
        for (const s of input.splits) {
          if (!activeSet.has(s.userId) && existingSplitByUser.get(s.userId) !== s.sharePaise) {
            return {
              ok: false,
              result: fail('MEMBER_NOT_ACTIVE', 'Every participant must be an active member of this group.'),
            };
          }
        }

        const beforeSnapshot = buildExpenseAuditSnapshot({
          id: existing.id,
          payerUserId: existing.payerUserId,
          amountPaise: existing.amountPaise,
          expenseDate: utcDateToDateString(existing.expenseDate),
          category: existing.category,
          description: existing.description,
          splitMethod: existing.splitMethod,
          version: existing.version,
          splits: existing.splits,
        });

        await tx.expenseSplit.deleteMany({
          where: { expenseId: existing.id },
        });

        const updated = await tx.expense.update({
          where: { id: existing.id },
          data: {
            payerUserId: input.payerUserId,
            amountPaise: input.amountPaise,
            expenseDate: dateStringToUtcDate(input.expenseDate),
            category: input.category,
            description: input.description,
            splitMethod: input.splitMethod,
            version: { increment: 1 },
            updatedBy: input.actorUserId,
          },
        });

        await tx.expenseSplit.createMany({
          data: input.splits.map((s) => ({
            expenseId: existing.id,
            groupId: input.groupId,
            userId: s.userId,
            sharePaise: s.sharePaise,
            inputBp: s.inputBp,
            inputPaise: s.inputPaise,
          })),
        });

        const afterSnapshot = buildExpenseAuditSnapshot({
          id: updated.id,
          payerUserId: input.payerUserId,
          amountPaise: input.amountPaise,
          expenseDate: input.expenseDate,
          category: input.category,
          description: input.description,
          splitMethod: input.splitMethod,
          version: updated.version,
          splits: input.splits,
        });

        return {
          ok: true,
          data: { id: updated.id, version: updated.version, netDelta: {} },
          buildResult: (netDelta) => ({ id: updated.id, version: updated.version, netDelta }),
          audit: {
            action: 'EXPENSE_UPDATED',
            entityType: 'EXPENSE',
            entityId: updated.id,
            before: beforeSnapshot,
            after: afterSnapshot,
          },
        };
      },
    });
  }

  async deleteExpense(input: {
    groupId: string;
    expenseId: string;
    expectedVersion: number;
    actorUserId: string;
    now: Date;
    requestId: string;
  }): Promise<ActionResult<ExpenseMutationOutcome>> {
    return runFinancialMutation({
      actorUserId: input.actorUserId,
      groupId: input.groupId,
      requestId: input.requestId,
      work: async (tx, actor) => {
        const editPolicy = canEditExpense(actor, false);
        if (!editPolicy.allowed) {
          return { ok: false, result: fail(editPolicy.code, editPolicy.message) };
        }

        const existing = await tx.expense.findFirst({
          where: { id: input.expenseId, groupId: input.groupId },
          include: {
            splits: {
              orderBy: { userId: 'asc' },
            },
          },
        });
        if (!existing) {
          return { ok: false, result: fail('VALIDATION_FAILED', 'Expense not found.') };
        }
        if (existing.deletedAt !== null) {
          return {
            ok: false,
            result: fail('EXPENSE_DELETED', 'This expense has already been deleted.'),
          };
        }
        if (existing.version !== input.expectedVersion) {
          return {
            ok: false,
            result: fail(
              'STALE_VERSION',
              'Someone else edited this expense. Reloaded the latest version before deleting.',
            ),
          };
        }

        const members = await tx.groupMember.findMany({
          where: { groupId: input.groupId },
          include: { user: { select: { name: true } } },
        });
        const activeSet = new Set(members.filter((m) => m.status === 'ACTIVE').map((m) => m.userId));
        const nameById = new Map(members.map((m) => [m.userId, m.user.name]));

        const formerCheck = checkFormerMemberInvariant({
          oldExpense: {
            payerUserId: existing.payerUserId,
            amountPaise: existing.amountPaise,
            splits: existing.splits.map((s) => ({ userId: s.userId, sharePaise: s.sharePaise })),
          },
          newExpense: null,
          activeMemberIds: activeSet,
          nameById,
        });
        if (!formerCheck.allowed) {
          return { ok: false, result: fail(formerCheck.code, formerCheck.message) };
        }

        const beforeSnapshot = buildExpenseAuditSnapshot({
          id: existing.id,
          payerUserId: existing.payerUserId,
          amountPaise: existing.amountPaise,
          expenseDate: utcDateToDateString(existing.expenseDate),
          category: existing.category,
          description: existing.description,
          splitMethod: existing.splitMethod,
          version: existing.version,
          splits: existing.splits,
        });

        const updated = await tx.expense.update({
          where: { id: existing.id },
          data: {
            deletedAt: input.now,
            deletedBy: input.actorUserId,
            version: { increment: 1 },
          },
        });

        return {
          ok: true,
          data: { id: updated.id, version: updated.version, netDelta: {} },
          buildResult: (netDelta) => ({ id: updated.id, version: updated.version, netDelta }),
          audit: {
            action: 'EXPENSE_DELETED',
            entityType: 'EXPENSE',
            entityId: updated.id,
            before: beforeSnapshot,
            after: null,
          },
        };
      },
    });
  }

  async getExpenseHistory(input: {
    groupId: string;
    expenseId: string;
    actorUserId: string;
  }): Promise<ActionResult<ExpenseAuditEntry[]>> {
    const member = await prisma.groupMember.findUnique({
      where: {
        groupId_userId: { groupId: input.groupId, userId: input.actorUserId },
      },
    });
    const snapshot: MembershipSnapshot | null = member
      ? {
          groupId: member.groupId,
          userId: member.userId,
          role: member.role,
          status: member.status,
        }
      : null;
    if (!canViewGroup(snapshot)) {
      return fail('NOT_A_MEMBER', "This group isn't available to you.");
    }

    const [events, groupMembers] = await Promise.all([
      prisma.auditEvent.findMany({
        where: {
          groupId: input.groupId,
          entityType: 'EXPENSE',
          entityId: input.expenseId,
        },
        include: {
          actor: { select: { name: true } },
        },
        orderBy: { id: 'desc' },
      }),
      prisma.groupMember.findMany({
        where: { groupId: input.groupId },
        include: { user: { select: { name: true } } },
      }),
    ]);

    const memberNames: Record<string, string> = {};
    for (const m of groupMembers) {
      memberNames[m.userId] = m.user.name;
    }

    const entries: ExpenseAuditEntry[] = [];
    for (const ev of events) {
      if (
        ev.action !== 'EXPENSE_CREATED' &&
        ev.action !== 'EXPENSE_UPDATED' &&
        ev.action !== 'EXPENSE_DELETED'
      ) {
        continue;
      }
      const rawEffects = ev.effects as { netDelta?: Record<string, number> } | null;
      entries.push({
        id: ev.id.toString(),
        occurredAt: ev.occurredAt,
        action: ev.action,
        actorUserId: ev.actorUserId,
        actorName: ev.actor.name,
        before: (ev.before as ExpenseAuditSnapshot | null) ?? null,
        after: (ev.after as ExpenseAuditSnapshot | null) ?? null,
        netDelta: rawEffects?.netDelta ?? {},
        memberNames,
      });
    }

    return ok(entries);
  }

  async listExpenses(input: {
    groupId: string;
    actorUserId: string;
    filter: ListExpensesFilter;
  }): Promise<ActionResult<ListExpensesResult>> {
    const member = await prisma.groupMember.findUnique({
      where: {
        groupId_userId: { groupId: input.groupId, userId: input.actorUserId },
      },
    });
    const snapshot: MembershipSnapshot | null = member
      ? {
          groupId: member.groupId,
          userId: member.userId,
          role: member.role,
          status: member.status,
        }
      : null;

    if (!canViewGroup(snapshot)) {
      return fail('NOT_A_MEMBER', "This group isn't available to you.");
    }

    const baseWhere: Prisma.ExpenseWhereInput = {
      groupId: input.groupId,
      deletedAt: null,
      ...(input.filter.category ? { category: input.filter.category } : {}),
      ...(input.filter.fromDate || input.filter.toDate
        ? {
            expenseDate: {
              ...(input.filter.fromDate ? { gte: dateStringToUtcDate(input.filter.fromDate) } : {}),
              ...(input.filter.toDate ? { lte: dateStringToUtcDate(input.filter.toDate) } : {}),
            },
          }
        : {}),
      ...(input.filter.memberUserId
        ? {
            OR: [
              { payerUserId: input.filter.memberUserId },
              { splits: { some: { userId: input.filter.memberUserId } } },
            ],
          }
        : {}),
    };

    const activeWhere: Prisma.ExpenseWhereInput = { ...baseWhere, archivedAt: null };
    const archivedWhere: Prisma.ExpenseWhereInput = {
      ...baseWhere,
      archivedAt: { not: null },
    };

    const expenseInclude = {
      payer: {
        include: {
          user: { select: { id: true, name: true } },
        },
      },
      splits: {
        include: {
          member: {
            include: {
              user: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { userId: 'asc' as const },
      },
    };

    const [activeRows, activeAgg, archivedRows, archivedAgg] = await Promise.all([
      prisma.expense.findMany({
        where: activeWhere,
        include: expenseInclude,
        orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
      }),
      prisma.expense.aggregate({
        where: activeWhere,
        _sum: { amountPaise: true },
      }),
      prisma.expense.findMany({
        where: archivedWhere,
        include: expenseInclude,
        orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
      }),
      prisma.expense.aggregate({
        where: archivedWhere,
        _sum: { amountPaise: true },
      }),
    ]);

    const mapRow = (row: (typeof activeRows)[number]) => ({
      id: row.id,
      groupId: row.groupId,
      payerUserId: row.payerUserId,
      payerName: row.payer.user.name,
      amountPaise: row.amountPaise,
      expenseDate: utcDateToDateString(row.expenseDate),
      category: row.category,
      description: row.description,
      splitMethod: row.splitMethod,
      version: row.version,
      createdBy: row.createdBy,
      createdAt: row.createdAt,
      archivedAt: row.archivedAt,
      splits: row.splits.map((s) => ({
        userId: s.userId,
        userName: s.member.user.name,
        sharePaise: s.sharePaise,
        inputPaise: s.inputPaise,
        inputBp: s.inputBp,
      })),
    });

    return ok({
      totalPaise: safeAggregateToNumber(activeAgg._sum.amountPaise),
      expenses: activeRows.map(mapRow),
      archivedTotalPaise: safeAggregateToNumber(archivedAgg._sum.amountPaise),
      archivedExpenses: archivedRows.map(mapRow),
    });
  }

  async archiveAllExpenses(input: {
    groupId: string;
    actorUserId: string;
    now: Date;
  }): Promise<ActionResult<{ archivedCount: number }>> {
    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; archived_at: Date | null }>>`
        SELECT id, archived_at
        FROM expense_group
        WHERE id = ${input.groupId}::uuid
        FOR UPDATE
      `;
      const group = locked[0];
      if (!group) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const actorRow = await tx.groupMember.findUnique({
        where: { groupId_userId: { groupId: input.groupId, userId: input.actorUserId } },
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

      const res = await tx.expense.updateMany({
        where: {
          groupId: input.groupId,
          deletedAt: null,
          archivedAt: null,
        },
        data: {
          archivedAt: input.now,
          archivedBy: input.actorUserId,
        },
      });

      return ok({ archivedCount: res.count });
    });
  }

  async unarchiveExpense(input: {
    groupId: string;
    expenseId: string;
    actorUserId: string;
  }): Promise<ActionResult<{ id: string }>> {
    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; archived_at: Date | null }>>`
        SELECT id, archived_at
        FROM expense_group
        WHERE id = ${input.groupId}::uuid
        FOR UPDATE
      `;
      const group = locked[0];
      if (!group) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const actorRow = await tx.groupMember.findUnique({
        where: { groupId_userId: { groupId: input.groupId, userId: input.actorUserId } },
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

      const existing = await tx.expense.findFirst({
        where: { id: input.expenseId, groupId: input.groupId, deletedAt: null },
      });
      if (!existing) {
        return fail('VALIDATION_FAILED', 'Expense not found.');
      }

      await tx.expense.update({
        where: { id: existing.id },
        data: {
          archivedAt: null,
          archivedBy: null,
        },
      });

      return ok({ id: existing.id });
    });
  }

  async unarchiveAllExpenses(input: {
    groupId: string;
    actorUserId: string;
  }): Promise<ActionResult<{ restoredCount: number }>> {
    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; archived_at: Date | null }>>`
        SELECT id, archived_at
        FROM expense_group
        WHERE id = ${input.groupId}::uuid
        FOR UPDATE
      `;
      const group = locked[0];
      if (!group) {
        return fail('NOT_A_MEMBER', "This group isn't available to you.");
      }

      const actorRow = await tx.groupMember.findUnique({
        where: { groupId_userId: { groupId: input.groupId, userId: input.actorUserId } },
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

      const res = await tx.expense.updateMany({
        where: {
          groupId: input.groupId,
          deletedAt: null,
          archivedAt: { not: null },
        },
        data: {
          archivedAt: null,
          archivedBy: null,
        },
      });

      return ok({ restoredCount: res.count });
    });
  }

  async clearAllExpenses(input: {
    groupId: string;
    actorUserId: string;
    now: Date;
    requestId: string;
  }): Promise<
    ActionResult<{
      clearedCount: number;
      voidedSettlementCount: number;
      netDelta: Record<string, number>;
    }>
  > {
    return runFinancialMutation({
      actorUserId: input.actorUserId,
      groupId: input.groupId,
      requestId: input.requestId,
      work: async (tx, actor, netsBefore) => {
        const editPolicy = canEditExpense(actor, false);
        if (!editPolicy.allowed) {
          return { ok: false, result: fail(editPolicy.code, editPolicy.message) };
        }

        const [existingList, archivedCount, activeSettlements, members] = await Promise.all([
          tx.expense.findMany({
            where: { groupId: input.groupId, deletedAt: null, archivedAt: null },
            include: {
              splits: {
                orderBy: { userId: 'asc' },
              },
            },
          }),
          tx.expense.count({
            where: { groupId: input.groupId, deletedAt: null, archivedAt: { not: null } },
          }),
          tx.settlement.findMany({
            where: { groupId: input.groupId, voidedAt: null },
          }),
          tx.groupMember.findMany({
            where: { groupId: input.groupId },
            include: { user: { select: { name: true } } },
          }),
        ]);

        if (existingList.length === 0 && activeSettlements.length === 0) {
          return {
            ok: false,
            result: fail(
              'VALIDATION_FAILED',
              archivedCount > 0
                ? 'Restore archived expenses before clearing them.'
                : 'There are no active expenses or settlements to clear.',
            ),
          };
        }

        const hasUnsettledBalances = Array.from(netsBefore.values()).some((net) => net !== 0);
        if (existingList.length > 0 && hasUnsettledBalances) {
          return {
            ok: false,
            result: fail(
              'OUTSTANDING_BALANCE',
              'Settle all outstanding group balances (₹0.00) before clearing expenses.',
            ),
          };
        }

        if (existingList.length === 0 && archivedCount > 0) {
          return {
            ok: false,
            result: fail(
              'OUTSTANDING_BALANCE',
              'Archived expenses still exist. Restore and settle them before clearing settlements.',
            ),
          };
        }

        const activeSet = new Set(members.filter((m) => m.status === 'ACTIVE').map((m) => m.userId));
        const nameById = new Map(members.map((m) => [m.userId, m.user.name]));

        for (const existing of existingList) {
          const formerCheck = checkFormerMemberInvariant({
            oldExpense: {
              payerUserId: existing.payerUserId,
              amountPaise: existing.amountPaise,
              splits: existing.splits.map((s) => ({ userId: s.userId, sharePaise: s.sharePaise })),
            },
            newExpense: null,
            activeMemberIds: activeSet,
            nameById,
          });
          if (!formerCheck.allowed) {
            return { ok: false, result: fail(formerCheck.code, formerCheck.message) };
          }
        }

        for (const s of activeSettlements) {
          if (!activeSet.has(s.fromUserId) || !activeSet.has(s.toUserId)) {
            const formerName =
              (!activeSet.has(s.fromUserId) ? nameById.get(s.fromUserId) : nameById.get(s.toUserId)) ??
              'A former member';
            return {
              ok: false,
              result: fail(
                'FORMER_MEMBER_AFFECTED',
                `${formerName} has left this group, so settlements involving them cannot be bulk cleared.`,
              ),
            };
          }
        }

        if (existingList.length > 0) {
          const targetIds = existingList.map((item) => item.id);
          await tx.expense.updateMany({
            where: { id: { in: targetIds } },
            data: {
              deletedAt: input.now,
              deletedBy: input.actorUserId,
              version: { increment: 1 },
            },
          });
        }

        const voidReason = 'Cleared with group expenses';
        if (activeSettlements.length > 0) {
          const settlementIds = activeSettlements.map((s) => s.id);
          await tx.settlement.updateMany({
            where: { id: { in: settlementIds } },
            data: {
              voidedAt: input.now,
              voidedBy: input.actorUserId,
              voidReason,
            },
          });
        }

        const netsAfter = await loadLiveGroupNetsInTx(tx, input.groupId);
        const totalNetDelta = diffNetBalances(netsBefore, netsAfter);

        const auditRows: Prisma.AuditEventCreateManyInput[] = [
          ...existingList.map((existing) => {
            const singleExpenseNet = computeNetBalances(
              [
                {
                  payerUserId: existing.payerUserId,
                  amountPaise: existing.amountPaise,
                  splits: existing.splits.map((s) => ({ userId: s.userId, sharePaise: s.sharePaise })),
                },
              ],
              [],
            );
            const singleDelta = diffNetBalances(singleExpenseNet, new Map());

            return {
              groupId: input.groupId,
              actorUserId: input.actorUserId,
              action: 'EXPENSE_DELETED' as const,
              entityType: 'EXPENSE' as const,
              entityId: existing.id,
              before: buildExpenseAuditSnapshot({
                id: existing.id,
                payerUserId: existing.payerUserId,
                amountPaise: existing.amountPaise,
                expenseDate: utcDateToDateString(existing.expenseDate),
                category: existing.category,
                description: existing.description,
                splitMethod: existing.splitMethod,
                version: existing.version,
                splits: existing.splits,
              }),
              effects: { netDelta: singleDelta },
              requestId: input.requestId,
            };
          }),
          ...activeSettlements.map((s) => {
            const singleSettlementNet = computeNetBalances(
              [],
              [{ fromUserId: s.fromUserId, toUserId: s.toUserId, amountPaise: s.amountPaise }],
            );
            const singleDelta = diffNetBalances(singleSettlementNet, new Map());
            return {
              groupId: input.groupId,
              actorUserId: input.actorUserId,
              action: 'SETTLEMENT_VOIDED' as const,
              entityType: 'SETTLEMENT' as const,
              entityId: s.id,
              before: {
                id: s.id,
                fromUserId: s.fromUserId,
                toUserId: s.toUserId,
                amountPaise: s.amountPaise,
                settledOn: utcDateToDateString(s.settledOn),
                note: s.note,
                voidedAt: null,
              },
              after: {
                id: s.id,
                fromUserId: s.fromUserId,
                toUserId: s.toUserId,
                amountPaise: s.amountPaise,
                settledOn: utcDateToDateString(s.settledOn),
                note: s.note,
                voidedAt: input.now.toISOString(),
                voidedBy: input.actorUserId,
                voidReason,
              },
              effects: { netDelta: singleDelta },
              requestId: input.requestId,
            };
          }),
        ];

        if (auditRows.length > 0) {
          await tx.auditEvent.createMany({ data: auditRows });
        }

        return {
          ok: true,
          data: {
            clearedCount: existingList.length,
            voidedSettlementCount: activeSettlements.length,
            netDelta: totalNetDelta,
          },
          audit: null,
        };
      },
    });
  }
}
