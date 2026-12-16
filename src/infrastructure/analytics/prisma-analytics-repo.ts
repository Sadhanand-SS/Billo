import { type ActionResult, fail, ok } from '@/application/errors';
import type {
  AnalyticsMemberWithGroups,
  AnalyticsReport,
  AnalyticsRepositoryPort,
  GroupSpendingRow,
} from '@/application/ports/analytics';
import {
  type AnalyticsExpenseInput,
  type AnalyticsFilterCriteria,
  type AnalyticsSettlementInput,
  computePureAnalytics,
  filterExpensesByCriteria,
} from '@/domain/analytics/analytics';
import { computeLedger } from '@/domain/ledger/compute-ledger';
import { prisma } from '@/infrastructure/db/prisma';
import { LIVE_EXPENSE_WHERE, LIVE_SETTLEMENT_WHERE } from '@/infrastructure/db/live-filters';

function utcDateToDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export class PrismaAnalyticsRepository implements AnalyticsRepositoryPort {
  async getAnalyticsReport(input: {
    actorUserId: string;
    criteria: AnalyticsFilterCriteria;
  }): Promise<ActionResult<AnalyticsReport>> {
    const memberships = await prisma.groupMember.findMany({
      where: { userId: input.actorUserId },
      include: {
        group: { select: { id: true, name: true } },
      },
      orderBy: { group: { name: 'asc' } },
    });

    const groups = memberships.map((m) => ({
      id: m.group.id,
      name: m.group.name,
    }));

    const allowedGroupIds = memberships.map((m) => m.groupId);
    if (input.criteria.groupId && !allowedGroupIds.includes(input.criteria.groupId)) {
      return fail('NOT_A_MEMBER', "This group isn't available to you.");
    }

    const targetGroupIds = input.criteria.groupId ? [input.criteria.groupId] : allowedGroupIds;
    if (targetGroupIds.length === 0) {
      return ok({
        totalSpendingPaise: 0,
        myPaidPaise: 0,
        mySharePaise: 0,
        myPaidMinusSharePaise: 0,
        monthlyTrend: [],
        dailyTrend: [],
        categoryTimeline: [],
        categoryBreakdown: [],
        memberBreakdown: [],
        activeSeriesMembers: [],
        settlementSlices: [],
        totalSettledPaise: 0,
        remainingToSettlePaise: 0,
        groupSpending: [],
        groups: [],
        availableMembers: [],
        rawExpenses: [],
        rawSettlements: [],
        allTimeNetTotalPaise: 0,
      });
    }

    const [groupMembersRows, expenseRows, settlementRows] = await Promise.all([
      prisma.groupMember.findMany({
        where: { groupId: { in: targetGroupIds } },
        include: { user: { select: { id: true, name: true } } },
        orderBy: [{ status: 'asc' }, { user: { name: 'asc' } }],
      }),
      prisma.expense.findMany({
        where: { groupId: { in: targetGroupIds }, ...LIVE_EXPENSE_WHERE },
        select: {
          id: true,
          groupId: true,
          payerUserId: true,
          amountPaise: true,
          expenseDate: true,
          category: true,
          splits: { select: { userId: true, sharePaise: true } },
        },
        orderBy: { expenseDate: 'asc' },
      }),
      prisma.settlement.findMany({
        where: { groupId: { in: targetGroupIds }, ...LIVE_SETTLEMENT_WHERE },
        select: {
          id: true,
          groupId: true,
          fromUserId: true,
          toUserId: true,
          amountPaise: true,
          settledOn: true,
        },
        orderBy: { settledOn: 'asc' },
      }),
    ]);

    const memberMap = new Map<string, AnalyticsMemberWithGroups>();
    for (const row of groupMembersRows) {
      const existing = memberMap.get(row.userId);
      if (existing) {
        if (!existing.groupIds.includes(row.groupId)) {
          existing.groupIds.push(row.groupId);
        }
        if (row.status === 'ACTIVE') {
          existing.status = 'ACTIVE';
        }
      } else {
        memberMap.set(row.userId, {
          userId: row.userId,
          name: row.user.name,
          status: row.status,
          groupIds: [row.groupId],
        });
      }
    }
    const availableMembers = [...memberMap.values()].sort((a, b) => {
      if (a.userId === input.actorUserId) return -1;
      if (b.userId === input.actorUserId) return 1;
      return a.name.localeCompare(b.name);
    });

    const rawExpenses: AnalyticsExpenseInput[] = expenseRows.map((e) => ({
      id: e.id,
      groupId: e.groupId,
      payerUserId: e.payerUserId,
      amountPaise: e.amountPaise,
      expenseDate: utcDateToDateString(e.expenseDate),
      category: e.category,
      splits: e.splits,
    }));

    const rawSettlements: AnalyticsSettlementInput[] = settlementRows.map((s) => ({
      id: s.id,
      groupId: s.groupId,
      fromUserId: s.fromUserId,
      toUserId: s.toUserId,
      amountPaise: s.amountPaise,
      settledOn: utcDateToDateString(s.settledOn),
    }));

    const summary = computePureAnalytics({
      members: availableMembers,
      expenses: rawExpenses,
      settlements: rawSettlements,
      actorUserId: input.actorUserId,
      criteria: input.criteria,
    });

    // Group-wise spending (filtered) + all-time net balances (ignores date filters per A-14)
    const filteredExpenses = filterExpensesByCriteria(rawExpenses, {
      ...input.criteria,
      groupId: undefined,
    });

    const groupNameMap = new Map(groups.map((g) => [g.id, g.name]));
    let allTimeNetTotalPaise = 0;

    const groupSpending: GroupSpendingRow[] = targetGroupIds.map((gid) => {
      const allExps = rawExpenses.filter((e) => e.groupId === gid);
      const allStls = rawSettlements.filter((s) => s.groupId === gid);
      const ledger = computeLedger([input.actorUserId], allExps, allStls);
      const myNet = ledger.members.get(input.actorUserId)?.netPaise ?? 0;
      allTimeNetTotalPaise += myNet;

      const filteredGroupExps = filteredExpenses.filter((e) => e.groupId === gid);
      let totalSpendingPaise = 0;
      let myPaidPaise = 0;
      let mySharePaise = 0;
      for (const e of filteredGroupExps) {
        totalSpendingPaise += e.amountPaise;
        if (e.payerUserId === input.actorUserId) myPaidPaise += e.amountPaise;
        const mySplit = e.splits.find((s) => s.userId === input.actorUserId);
        if (mySplit) mySharePaise += mySplit.sharePaise;
      }

      return {
        groupId: gid,
        groupName: groupNameMap.get(gid) ?? 'Group',
        totalSpendingPaise,
        myPaidPaise,
        mySharePaise,
        myNetAllTimePaise: myNet,
      };
    });

    return ok({
      ...summary,
      groupSpending,
      groups,
      availableMembers,
      rawExpenses,
      rawSettlements,
      allTimeNetTotalPaise,
    });
  }
}
