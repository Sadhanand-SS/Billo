import { type ActionResult, fail, ok } from '@/application/errors';
import type {
  DashboardGroupPosition,
  DashboardPositionSummary,
  GroupLedgerView,
  LedgerRepositoryPort,
} from '@/application/ports/ledger';
import { computeLedger } from '@/domain/ledger/compute-ledger';
import { type MembershipSnapshot, canViewGroup } from '@/domain/policies/group-policies';
import { prisma } from '@/infrastructure/db/prisma';
import { LIVE_EXPENSE_WHERE, LIVE_SETTLEMENT_WHERE } from '@/infrastructure/db/live-filters';

export class PrismaLedgerRepository implements LedgerRepositoryPort {
  async getGroupLedger(
    groupId: string,
    actorUserId: string,
  ): Promise<ActionResult<GroupLedgerView>> {
    const member = await prisma.groupMember.findUnique({
      where: {
        groupId_userId: { groupId, userId: actorUserId },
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

    const [members, expenses, settlements, latestAudit] = await Promise.all([
      prisma.groupMember.findMany({
        where: { groupId },
        include: {
          user: { select: { id: true, name: true } },
        },
        orderBy: [{ status: 'asc' }, { user: { name: 'asc' } }],
      }),
      prisma.expense.findMany({
        where: { groupId, ...LIVE_EXPENSE_WHERE },
        select: {
          payerUserId: true,
          amountPaise: true,
          splits: {
            select: { userId: true, sharePaise: true },
          },
        },
      }),
      prisma.settlement.findMany({
        where: { groupId, ...LIVE_SETTLEMENT_WHERE },
        select: {
          fromUserId: true,
          toUserId: true,
          amountPaise: true,
        },
      }),
      prisma.auditEvent.findFirst({
        where: { groupId },
        orderBy: { id: 'desc' },
        select: { id: true },
      }),
    ]);

    const nameById = new Map(members.map((m) => [m.userId, m.user.name]));
    const statusById = new Map(members.map((m) => [m.userId, m.status]));

    const ledger = computeLedger(
      members.map((m) => m.userId),
      expenses,
      settlements,
    );

    const memberRows = members.map((m) => {
      const summary = ledger.members.get(m.userId);
      return {
        userId: m.userId,
        name: m.user.name,
        status: statusById.get(m.userId) ?? m.status,
        paidPaise: summary?.paidPaise ?? 0,
        sharePaise: summary?.sharePaise ?? 0,
        netPaise: summary?.netPaise ?? 0,
      };
    });

    return ok({
      totalSpendingPaise: ledger.totalSpendingPaise,
      members: memberRows,
      suggestions: ledger.suggestions.map((s) => ({
        fromUserId: s.fromUserId,
        fromName: nameById.get(s.fromUserId) ?? 'Member',
        toUserId: s.toUserId,
        toName: nameById.get(s.toUserId) ?? 'Member',
        amountPaise: s.amountPaise,
      })),
      pairs: ledger.pairs.map((p) => ({
        debtorUserId: p.debtorUserId,
        debtorName: nameById.get(p.debtorUserId) ?? 'Member',
        creditorUserId: p.creditorUserId,
        creditorName: nameById.get(p.creditorUserId) ?? 'Member',
        amountPaise: p.amountPaise,
      })),
      latestAuditEventId: latestAudit ? latestAudit.id.toString() : '0',
    });
  }

  async getLatestGroupAuditId(
    groupId: string,
    actorUserId: string,
  ): Promise<ActionResult<{ latestAuditId: string }>> {
    const member = await prisma.groupMember.findUnique({
      where: {
        groupId_userId: { groupId, userId: actorUserId },
      },
      select: { groupId: true, userId: true, role: true, status: true },
    });
    if (!canViewGroup(member)) {
      return fail('NOT_A_MEMBER', "This group isn't available to you.");
    }

    const latest = await prisma.auditEvent.findFirst({
      where: { groupId },
      orderBy: { id: 'desc' },
      select: { id: true },
    });
    return ok({ latestAuditId: latest ? latest.id.toString() : '0' });
  }

  async getLatestUserAuditId(actorUserId: string): Promise<{ latestAuditId: string }> {
    const latest = await prisma.auditEvent.findFirst({
      where: {
        group: {
          members: {
            some: { userId: actorUserId },
          },
        },
      },
      orderBy: { id: 'desc' },
      select: { id: true },
    });
    return { latestAuditId: latest ? latest.id.toString() : '0' };
  }

  async getDashboardPosition(actorUserId: string): Promise<DashboardPositionSummary> {
    const memberships = await prisma.groupMember.findMany({
      where: { userId: actorUserId },
      include: {
        group: {
          include: {
            _count: {
              select: {
                members: { where: { status: 'ACTIVE' } },
              },
            },
          },
        },
      },
      orderBy: { group: { updatedAt: 'desc' } },
    });

    if (memberships.length === 0) {
      return {
        totalPaidPaise: 0,
        totalSharePaise: 0,
        totalOwedToMePaise: 0,
        totalIOwePaise: 0,
        netPositionPaise: 0,
        latestAuditEventId: '0',
        groups: [],
      };
    }

    const groupIds = memberships.map((m) => m.groupId);
    const [allExpenses, allSettlements, latestAudit] = await Promise.all([
      prisma.expense.findMany({
        where: {
          groupId: { in: groupIds },
          ...LIVE_EXPENSE_WHERE,
        },
        select: {
          groupId: true,
          payerUserId: true,
          amountPaise: true,
          splits: {
            select: { userId: true, sharePaise: true },
          },
        },
      }),
      prisma.settlement.findMany({
        where: {
          groupId: { in: groupIds },
          ...LIVE_SETTLEMENT_WHERE,
        },
        select: {
          groupId: true,
          fromUserId: true,
          toUserId: true,
          amountPaise: true,
        },
      }),
      prisma.auditEvent.findFirst({
        where: { groupId: { in: groupIds } },
        orderBy: { id: 'desc' },
        select: { id: true },
      }),
    ]);

    const expensesByGroup = new Map<string, typeof allExpenses>();
    for (const exp of allExpenses) {
      const list = expensesByGroup.get(exp.groupId) ?? [];
      list.push(exp);
      expensesByGroup.set(exp.groupId, list);
    }

    const settlementsByGroup = new Map<string, typeof allSettlements>();
    for (const stl of allSettlements) {
      const list = settlementsByGroup.get(stl.groupId) ?? [];
      list.push(stl);
      settlementsByGroup.set(stl.groupId, list);
    }

    let totalPaidPaise = 0;
    let totalSharePaise = 0;
    let totalOwedToMePaise = 0;
    let totalIOwePaise = 0;

    const groups: DashboardGroupPosition[] = memberships.map((m) => {
      const groupExpenses = expensesByGroup.get(m.groupId) ?? [];
      const groupSettlements = settlementsByGroup.get(m.groupId) ?? [];
      const ledger = computeLedger([actorUserId], groupExpenses, groupSettlements);
      const mine = ledger.members.get(actorUserId);
      const myPaidPaise = mine?.paidPaise ?? 0;
      const mySharePaise = mine?.sharePaise ?? 0;
      const myNetPaise = mine?.netPaise ?? 0;

      totalPaidPaise += myPaidPaise;
      totalSharePaise += mySharePaise;
      if (myNetPaise > 0) {
        totalOwedToMePaise += myNetPaise;
      } else if (myNetPaise < 0) {
        totalIOwePaise += -myNetPaise;
      }

      return {
        id: m.group.id,
        name: m.group.name,
        description: m.group.description,
        archivedAt: m.group.archivedAt,
        myRole: m.role,
        myStatus: m.status,
        activeMemberCount: m.group._count.members,
        myPaidPaise,
        mySharePaise,
        myNetPaise,
      };
    });

    return {
      totalPaidPaise,
      totalSharePaise,
      totalOwedToMePaise,
      totalIOwePaise,
      netPositionPaise: totalOwedToMePaise - totalIOwePaise,
      latestAuditEventId: latestAudit ? latestAudit.id.toString() : '0',
      groups,
    };
  }
}
