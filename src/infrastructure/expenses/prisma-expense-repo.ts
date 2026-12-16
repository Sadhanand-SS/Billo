import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { type ActionResult, fail, ok } from '@/application/errors';
import type {
  ClearAllExpectedCounts,
  ExpenseAuditEntry,
  ExpenseAuditSnapshot,
  ExpenseMutationOutcome,
  ExpenseRepositoryPort,
  ListExpensesFilter,
  ListExpensesResult,
} from '@/application/ports/expenses';
import {
  canEditExpense,
  checkClearAllPreconditions,
  checkFormerMemberInvariant,
  partitionArchivedSettlementsByArchiveBatch,
} from '@/domain/expense-edit/expense-edit-rules';
import type { ExpenseCategoryValue } from '@/domain/expenses/categories';
import { computeNetBalances, diffNetBalances } from '@/domain/ledger/net-balances';
import {
  type MembershipSnapshot,
  canClearGroup,
  canViewGroup,
} from '@/domain/policies/group-policies';
import type { ComputedSplitRow, SplitMethodValue } from '@/domain/splits/split-engine';
import { safeAggregateToNumber } from '@/infrastructure/db/aggregate';
import { loadLiveGroupNetsInTx, runFinancialMutation } from '@/infrastructure/db/financial-mutation';
import { LIVE_EXPENSE_WHERE, LIVE_SETTLEMENT_WHERE } from '@/infrastructure/db/live-filters';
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
        if (existing.archivedAt !== null) {
          return {
            ok: false,
            result: fail(
              'STALE_VERSION',
              'This expense was archived. Restore it before making changes.',
            ),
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
            archiveBatchId: null,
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
        if (existing.archivedAt !== null) {
          return {
            ok: false,
            result: fail(
              'STALE_VERSION',
              'This expense was archived. Restore it before making changes.',
            ),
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
            archiveBatchId: null,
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

    const [events, groupArchiveEvents, groupMembers] = await Promise.all([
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
      prisma.auditEvent.findMany({
        where: {
          groupId: input.groupId,
          entityType: 'GROUP',
          action: { in: ['EXPENSES_ARCHIVED', 'EXPENSES_RESTORED'] },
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

    const matchingGroupEvents = groupArchiveEvents.filter((ev) => {
      const afterObj = ev.after as { expenseIds?: unknown } | null;
      return (
        Array.isArray(afterObj?.expenseIds) &&
        afterObj.expenseIds.includes(input.expenseId)
      );
    });

    const combinedEvents = [...events, ...matchingGroupEvents].sort((a, b) =>
      a.id > b.id ? -1 : a.id < b.id ? 1 : 0,
    );

    const entries: ExpenseAuditEntry[] = [];
    for (const ev of combinedEvents) {
      if (
        ev.action !== 'EXPENSE_CREATED' &&
        ev.action !== 'EXPENSE_UPDATED' &&
        ev.action !== 'EXPENSE_DELETED' &&
        ev.action !== 'EXPENSES_ARCHIVED' &&
        ev.action !== 'EXPENSES_RESTORED'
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
    requestId: string;
  }): Promise<ActionResult<{ archivedCount: number; archivedSettlementCount: number }>> {
    return runFinancialMutation({
      actorUserId: input.actorUserId,
      groupId: input.groupId,
      requestId: input.requestId,
      work: async (tx) => {
        const [expenses, settlements, members] = await Promise.all([
          tx.expense.findMany({
            where: { groupId: input.groupId, ...LIVE_EXPENSE_WHERE },
            select: {
              id: true,
              payerUserId: true,
              amountPaise: true,
              splits: { select: { userId: true, sharePaise: true } },
            },
          }),
          tx.settlement.findMany({
            where: { groupId: input.groupId, ...LIVE_SETTLEMENT_WHERE },
            select: {
              id: true,
              fromUserId: true,
              toUserId: true,
              amountPaise: true,
            },
          }),
          tx.groupMember.findMany({
            where: { groupId: input.groupId },
            include: { user: { select: { name: true } } },
          }),
        ]);

        if (expenses.length === 0) {
          return {
            ok: false,
            result: fail('VALIDATION_FAILED', 'There are no active expenses to archive.'),
          };
        }

        const activeSet = new Set(members.filter((m) => m.status === 'ACTIVE').map((m) => m.userId));
        const nameById = new Map(members.map((m) => [m.userId, m.user.name]));
        const movedNets = computeNetBalances(expenses, settlements);

        for (const [userId, net] of movedNets.entries()) {
          if (net !== 0 && !activeSet.has(userId)) {
            const name = nameById.get(userId) ?? 'A former member';
            return {
              ok: false,
              result: fail(
                'FORMER_MEMBER_AFFECTED',
                `${name} has left this group, so open balances involving them cannot be archived.`,
              ),
            };
          }
        }

        const expenseIds = expenses.map((e) => e.id);
        const settlementIds = settlements.map((s) => s.id);
        const archiveBatchId = randomUUID();
        const mark = {
          archivedAt: input.now,
          archivedBy: input.actorUserId,
          archiveBatchId,
        };

        await tx.expense.updateMany({
          where: { id: { in: expenseIds } },
          data: {
            ...mark,
            version: { increment: 1 },
          },
        });

        if (settlementIds.length > 0) {
          await tx.settlement.updateMany({
            where: { id: { in: settlementIds } },
            data: mark,
          });
        }

        return {
          ok: true,
          data: {
            archivedCount: expenseIds.length,
            archivedSettlementCount: settlementIds.length,
          },
          audit: {
            action: 'EXPENSES_ARCHIVED',
            entityType: 'GROUP',
            entityId: input.groupId,
            before: null,
            after: {
              archiveBatchId,
              expenseIds,
              settlementIds,
              archivedCount: expenseIds.length,
              archivedSettlementCount: settlementIds.length,
            },
          },
        };
      },
    });
  }

  async unarchiveExpense(input: {
    groupId: string;
    expenseId: string;
    actorUserId: string;
    requestId: string;
  }): Promise<ActionResult<{ id: string }>> {
    return runFinancialMutation({
      actorUserId: input.actorUserId,
      groupId: input.groupId,
      requestId: input.requestId,
      work: async (tx) => {
        const [existing, members] = await Promise.all([
          tx.expense.findFirst({
            where: { id: input.expenseId, groupId: input.groupId, deletedAt: null },
            include: {
              splits: { select: { userId: true, sharePaise: true } },
            },
          }),
          tx.groupMember.findMany({
            where: { groupId: input.groupId },
            include: { user: { select: { name: true } } },
          }),
        ]);

        if (!existing) {
          return {
            ok: false,
            result: fail('VALIDATION_FAILED', 'Expense not found.'),
          };
        }
        if (existing.archivedAt === null) {
          return {
            ok: false,
            result: fail('VALIDATION_FAILED', 'This expense is already active.'),
          };
        }

        const activeSet = new Set(members.filter((m) => m.status === 'ACTIVE').map((m) => m.userId));
        const nameById = new Map(members.map((m) => [m.userId, m.user.name]));
        const movedNets = computeNetBalances([existing], []);

        for (const [userId, net] of movedNets.entries()) {
          if (net !== 0 && !activeSet.has(userId)) {
            const name = nameById.get(userId) ?? 'A former member';
            return {
              ok: false,
              result: fail(
                'FORMER_MEMBER_AFFECTED',
                `${name} has left this group, so restoring this expense would reopen a balance for them. Re-invite them first.`,
              ),
            };
          }
        }

        await tx.expense.update({
          where: { id: existing.id },
          data: {
            archivedAt: null,
            archivedBy: null,
            version: { increment: 1 },
          },
        });

        return {
          ok: true,
          data: { id: existing.id },
          audit: {
            action: 'EXPENSES_RESTORED',
            entityType: 'GROUP',
            entityId: input.groupId,
            before: null,
            after: {
              expenseIds: [existing.id],
              settlementIds: [],
              description: existing.description,
              singleRestore: true,
            },
          },
        };
      },
    });
  }

  async unarchiveAllExpenses(input: {
    groupId: string;
    actorUserId: string;
    now: Date;
    requestId: string;
  }): Promise<
    ActionResult<{
      restoredCount: number;
      restoredSettlementCount: number;
      voidedOrphanedSettlementCount: number;
    }>
  > {
    const ORPHANED_VOID_REASON =
      'Voided automatically on restore: underlying expense debt was already settled or deleted';

    return runFinancialMutation({
      actorUserId: input.actorUserId,
      groupId: input.groupId,
      requestId: input.requestId,
      work: async (tx) => {
        const [expenses, settlements, liveExpenses, liveSettlements, members] = await Promise.all([
          tx.expense.findMany({
            where: { groupId: input.groupId, deletedAt: null, archivedAt: { not: null } },
            select: {
              id: true,
              payerUserId: true,
              amountPaise: true,
              archiveBatchId: true,
              splits: { select: { userId: true, sharePaise: true } },
            },
          }),
          tx.settlement.findMany({
            where: { groupId: input.groupId, voidedAt: null, archivedAt: { not: null } },
            select: {
              id: true,
              fromUserId: true,
              toUserId: true,
              amountPaise: true,
              settledOn: true,
              note: true,
              archiveBatchId: true,
            },
            orderBy: [{ settledOn: 'asc' }, { createdAt: 'asc' }],
          }),
          tx.expense.findMany({
            where: { groupId: input.groupId, ...LIVE_EXPENSE_WHERE },
            select: {
              id: true,
              payerUserId: true,
              amountPaise: true,
              archiveBatchId: true,
              splits: { select: { userId: true, sharePaise: true } },
            },
          }),
          tx.settlement.findMany({
            where: { groupId: input.groupId, ...LIVE_SETTLEMENT_WHERE },
            select: {
              fromUserId: true,
              toUserId: true,
              amountPaise: true,
            },
            orderBy: [{ settledOn: 'asc' }, { createdAt: 'asc' }],
          }),
          tx.groupMember.findMany({
            where: { groupId: input.groupId },
            include: { user: { select: { name: true } } },
          }),
        ]);

        if (expenses.length === 0 && settlements.length === 0) {
          return {
            ok: false,
            result: fail(
              'VALIDATION_FAILED',
              'There are no archived expenses or settlements to restore.',
            ),
          };
        }

        // Only unmodified live expenses sharing an archived settlement's originating batchId join
        // `cohortExpenses` (excluding unrelated post-archive E3), while `allGroupExpenses` enforces
        // live-ledger safety against 3-party simplified settlements (e.g. Bharat -> Chitra).
        const settlementBatchSet = new Set(
          settlements
            .map((s) => s.archiveBatchId)
            .filter((id): id is string => typeof id === 'string'),
        );
        const liveBatchExpenses = liveExpenses.filter(
          (e) => e.archiveBatchId !== null && settlementBatchSet.has(e.archiveBatchId),
        );

        const { restorable, orphaned } = partitionArchivedSettlementsByArchiveBatch({
          cohortExpenses: [...expenses, ...liveBatchExpenses],
          allGroupExpenses: [...expenses, ...liveExpenses],
          liveSettlements,
          archivedSettlements: settlements,
        });

        const activeSet = new Set(members.filter((m) => m.status === 'ACTIVE').map((m) => m.userId));
        const nameById = new Map(members.map((m) => [m.userId, m.user.name]));
        const movedNets = computeNetBalances(expenses, restorable);

        for (const [userId, net] of movedNets.entries()) {
          if (net !== 0 && !activeSet.has(userId)) {
            const name = nameById.get(userId) ?? 'A former member';
            return {
              ok: false,
              result: fail(
                'FORMER_MEMBER_AFFECTED',
                `${name} has left this group, so restoring archived balances for them requires re-inviting them first.`,
              ),
            };
          }
        }

        const expenseIds = expenses.map((e) => e.id);
        const liveBatchExpenseIds = liveBatchExpenses.map((e) => e.id);
        const restorableIds = restorable.map((s) => s.id);
        const orphanedIds = orphaned.map((s) => s.id);
        const clearMark = { archivedAt: null, archivedBy: null, archiveBatchId: null };

        if (expenseIds.length > 0) {
          await tx.expense.updateMany({
            where: { id: { in: expenseIds } },
            data: {
              ...clearMark,
              version: { increment: 1 },
            },
          });
        }

        if (liveBatchExpenseIds.length > 0) {
          await tx.expense.updateMany({
            where: { id: { in: liveBatchExpenseIds } },
            data: { archiveBatchId: null },
          });
        }

        if (restorableIds.length > 0) {
          await tx.settlement.updateMany({
            where: { id: { in: restorableIds } },
            data: clearMark,
          });
        }

        if (orphanedIds.length > 0) {
          // settlement_guard() forbids simultaneous unarchive+void or voiding while archived_at IS NOT NULL,
          // so clear archive flags and batch lineage first, then void in the second statement inside the tx.
          await tx.settlement.updateMany({
            where: { id: { in: orphanedIds } },
            data: clearMark,
          });
          await tx.settlement.updateMany({
            where: { id: { in: orphanedIds } },
            data: {
              voidedAt: input.now,
              voidedBy: input.actorUserId,
              voidReason: ORPHANED_VOID_REASON,
            },
          });

          await tx.auditEvent.createMany({
            data: orphaned.map((s) => ({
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
                wasArchived: true,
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
                voidReason: ORPHANED_VOID_REASON,
              },
              effects: { netDelta: {} },
              requestId: input.requestId,
            })),
          });
        }

        return {
          ok: true,
          data: {
            restoredCount: expenseIds.length,
            restoredSettlementCount: restorableIds.length,
            voidedOrphanedSettlementCount: orphanedIds.length,
          },
          audit: {
            action: 'EXPENSES_RESTORED',
            entityType: 'GROUP',
            entityId: input.groupId,
            before: null,
            after: {
              expenseIds,
              settlementIds: restorableIds,
              voidedOrphanedSettlementIds: orphanedIds,
              restoredCount: expenseIds.length,
              restoredSettlementCount: restorableIds.length,
              voidedOrphanedSettlementCount: orphanedIds.length,
            },
          },
        };
      },
    });
  }

  async clearAllExpenses(input: {
    groupId: string;
    actorUserId: string;
    expected: ClearAllExpectedCounts;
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
        const clearPolicy = canClearGroup(actor);
        if (!clearPolicy.allowed) {
          return { ok: false, result: fail(clearPolicy.code, clearPolicy.message) };
        }

        const [existingList, archivedExpenses, archivedSettlements, activeSettlements, members] =
          await Promise.all([
            tx.expense.findMany({
              where: { groupId: input.groupId, ...LIVE_EXPENSE_WHERE },
              include: {
                splits: {
                  orderBy: { userId: 'asc' },
                },
              },
            }),
            tx.expense.findMany({
              where: { groupId: input.groupId, deletedAt: null, archivedAt: { not: null } },
              select: {
                payerUserId: true,
                amountPaise: true,
                archiveBatchId: true,
                splits: { select: { userId: true, sharePaise: true } },
              },
            }),
            tx.settlement.findMany({
              where: { groupId: input.groupId, voidedAt: null, archivedAt: { not: null } },
              select: {
                id: true,
                fromUserId: true,
                toUserId: true,
                amountPaise: true,
                archiveBatchId: true,
              },
              orderBy: [{ settledOn: 'asc' }, { createdAt: 'asc' }],
            }),
            tx.settlement.findMany({
              where: { groupId: input.groupId, ...LIVE_SETTLEMENT_WHERE },
            }),
            tx.groupMember.findMany({
              where: { groupId: input.groupId },
              include: { user: { select: { name: true } } },
            }),
          ]);

        const archivedCheck = partitionArchivedSettlementsByArchiveBatch({
          cohortExpenses: archivedExpenses,
          allGroupExpenses: archivedExpenses,
          liveSettlements: [],
          archivedSettlements,
        });

        const precondition = checkClearAllPreconditions({
          activeExpenseCount: existingList.length,
          archivedExpenseCount: archivedExpenses.length,
          archivedSettlementCount: archivedSettlements.length,
          hasOrphanedArchivedSettlements: archivedCheck.orphaned.length > 0,
          liveSettlementCount: activeSettlements.length,
          expectedActiveExpenses: input.expected.activeExpenses,
          expectedLiveSettlements: input.expected.liveSettlements,
          netsBefore,
        });
        if (!precondition.allowed) {
          return { ok: false, result: fail(precondition.code, precondition.message) };
        }

        const formerAffected = members.find(
          (m) => m.status !== 'ACTIVE' && (netsBefore.get(m.userId) ?? 0) !== 0,
        );
        if (formerAffected) {
          return {
            ok: false,
            result: fail(
              'FORMER_MEMBER_AFFECTED',
              `${formerAffected.user.name} has left with an open balance, so this group cannot be cleared.`,
            ),
          };
        }

        if (existingList.length > 0) {
          const targetIds = existingList.map((item) => item.id);
          await tx.expense.updateMany({
            where: { id: { in: targetIds } },
            data: {
              deletedAt: input.now,
              deletedBy: input.actorUserId,
              archiveBatchId: null,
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
        if (Array.from(netsAfter.values()).some((net) => net !== 0)) {
          throw new Error('CLEAR_ALL_NOT_ZERO');
        }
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
