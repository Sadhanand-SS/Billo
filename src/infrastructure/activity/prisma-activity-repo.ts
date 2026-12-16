import { type ActionResult, fail, ok } from '@/application/errors';
import type {
  ActivityFeedItem,
  ActivityFeedResult,
  ActivityRepositoryPort,
} from '@/application/ports/activity';
import { prisma } from '@/infrastructure/db/prisma';

export class PrismaActivityRepository implements ActivityRepositoryPort {
  async listActivityFeed(input: {
    actorUserId: string;
    groupId?: string;
    limit?: number;
  }): Promise<ActionResult<ActivityFeedResult>> {
    const memberships = await prisma.groupMember.findMany({
      where: { userId: input.actorUserId },
      include: {
        group: {
          select: { id: true, name: true },
        },
      },
      orderBy: { group: { name: 'asc' } },
    });

    const allowedGroupIds = memberships.map((m) => m.groupId);
    if (input.groupId && !allowedGroupIds.includes(input.groupId)) {
      return fail('NOT_A_MEMBER', "This group isn't available to you.");
    }

    const groups = memberships.map((m) => ({
      id: m.group.id,
      name: m.group.name,
    }));

    if (allowedGroupIds.length === 0) {
      return ok({ items: [], groups: [], latestAuditId: '0' });
    }

    const targetGroupIds = input.groupId ? [input.groupId] : allowedGroupIds;

    const [events, membersInGroups] = await Promise.all([
      prisma.auditEvent.findMany({
        where: { groupId: { in: targetGroupIds } },
        include: {
          actor: { select: { name: true } },
          group: { select: { name: true } },
        },
        orderBy: { id: 'desc' },
        take: Math.min(Math.max(input.limit ?? 60, 1), 100),
      }),
      prisma.groupMember.findMany({
        where: { groupId: { in: targetGroupIds } },
        include: { user: { select: { name: true } } },
      }),
    ]);

    const memberNamesByGroup = new Map<string, Record<string, string>>();
    for (const m of membersInGroups) {
      const rec = memberNamesByGroup.get(m.groupId) ?? {};
      rec[m.userId] = m.user.name;
      memberNamesByGroup.set(m.groupId, rec);
    }

    const items: ActivityFeedItem[] = events.map((ev) => {
      const rawEffects = ev.effects as { netDelta?: Record<string, number> } | null;
      return {
        id: ev.id.toString(),
        groupId: ev.groupId,
        groupName: ev.group?.name ?? null,
        actorUserId: ev.actorUserId,
        actorName: ev.actor.name,
        occurredAt: ev.occurredAt,
        action: ev.action,
        entityType: ev.entityType,
        entityId: ev.entityId,
        before: (ev.before as Record<string, unknown> | null) ?? null,
        after: (ev.after as Record<string, unknown> | null) ?? null,
        netDelta: rawEffects?.netDelta ?? {},
        memberNames: ev.groupId ? (memberNamesByGroup.get(ev.groupId) ?? {}) : {},
      };
    });

    return ok({
      items,
      groups,
      latestAuditId: items[0]?.id ?? '0',
    });
  }
}
