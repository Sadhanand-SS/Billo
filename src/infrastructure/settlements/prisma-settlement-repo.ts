import { type ActionResult, fail, ok } from '@/application/errors';
import type {
  CreateSettlementInput,
  SettlementItem,
  SettlementRepositoryPort,
  VoidSettlementInput,
} from '@/application/ports/settlements';
import { type MembershipSnapshot, canViewGroup } from '@/domain/policies/group-policies';
import { formatINR, toPaise } from '@/domain/money/paise';
import {
  canRecordSettlement,
  canVoidSettlement,
  validateSettlement,
} from '@/domain/settlement/settlement-rules';
import { runFinancialMutation } from '@/infrastructure/db/financial-mutation';
import { LIVE_SETTLEMENT_WHERE } from '@/infrastructure/db/live-filters';
import { prisma } from '@/infrastructure/db/prisma';

function dateStringToUtcDate(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

function utcDateToDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export class PrismaSettlementRepository implements SettlementRepositoryPort {
  async createSettlement(
    input: CreateSettlementInput,
  ): Promise<ActionResult<{ id: string; replayed: boolean }>> {
    return runFinancialMutation({
      actorUserId: input.actorUserId,
      groupId: input.groupId,
      requestId: input.requestId,
      work: async (tx, actor, netsBefore) => {
        // Hard idempotency check (FR-SET-4, RC-32): exact replay returns original; mismatched payload is refused
        const existingByKey = await tx.settlement.findUnique({
          where: {
            groupId_idempotencyKey: {
              groupId: input.groupId,
              idempotencyKey: input.idempotencyKey,
            },
          },
          select: {
            id: true,
            fromUserId: true,
            toUserId: true,
            amountPaise: true,
            settledOn: true,
          },
        });
        if (existingByKey) {
          const samePayload =
            existingByKey.fromUserId === input.fromUserId &&
            existingByKey.toUserId === input.toUserId &&
            existingByKey.amountPaise === input.amountPaise &&
            utcDateToDateString(existingByKey.settledOn) === input.settledOn;
          if (!samePayload) {
            return {
              ok: false,
              result: fail(
                'VALIDATION_FAILED',
                `${formatINR(toPaise(existingByKey.amountPaise))} was already recorded from this form. Close it and check the history.`,
              ),
            };
          }
          return {
            ok: true,
            data: { id: existingByKey.id, replayed: true },
            audit: null,
          };
        }

        const actorPolicy = canRecordSettlement(actor, input.fromUserId, input.toUserId);
        if (!actorPolicy.allowed) {
          return {
            ok: false,
            result: fail(actorPolicy.code, actorPolicy.message),
          };
        }

        const [fromRow, toRow] = await Promise.all([
          tx.groupMember.findUnique({
            where: { groupId_userId: { groupId: input.groupId, userId: input.fromUserId } },
            select: { groupId: true, userId: true, role: true, status: true },
          }),
          tx.groupMember.findUnique({
            where: { groupId_userId: { groupId: input.groupId, userId: input.toUserId } },
            select: { groupId: true, userId: true, role: true, status: true },
          }),
        ]);

        const validity = validateSettlement({
          fromUserId: input.fromUserId,
          toUserId: input.toUserId,
          fromMember: fromRow,
          toMember: toRow,
          payerNetPaise: netsBefore.get(input.fromUserId) ?? 0,
          payeeNetPaise: netsBefore.get(input.toUserId) ?? 0,
          amountPaise: input.amountPaise,
          settledOn: input.settledOn,
          now: input.now,
        });
        if (!validity.allowed) {
          return {
            ok: false,
            result: fail(validity.code, validity.message),
          };
        }

        // Soft duplicate check (A-11): same payer, payee, and amount within 10 minutes
        if (!input.confirmDuplicate) {
          const tenMinutesAgo = new Date(input.now.getTime() - 10 * 60 * 1000);
          const recentDuplicate = await tx.settlement.findFirst({
            where: {
              groupId: input.groupId,
              fromUserId: input.fromUserId,
              toUserId: input.toUserId,
              amountPaise: input.amountPaise,
              ...LIVE_SETTLEMENT_WHERE,
              createdAt: { gte: tenMinutesAgo },
            },
            select: { id: true },
          });
          if (recentDuplicate) {
            return {
              ok: false,
              result: fail(
                'POSSIBLE_DUPLICATE',
                'A settlement with the same payer, recipient, and amount was recorded within the last 10 minutes. Confirm if this is a separate payment.',
              ),
            };
          }
        }

        const created = await tx.settlement.create({
          data: {
            groupId: input.groupId,
            fromUserId: input.fromUserId,
            toUserId: input.toUserId,
            amountPaise: input.amountPaise,
            settledOn: dateStringToUtcDate(input.settledOn),
            note: input.note,
            idempotencyKey: input.idempotencyKey,
            createdBy: input.actorUserId,
          },
        });

        return {
          ok: true,
          data: { id: created.id, replayed: false },
          audit: {
            action: 'SETTLEMENT_CREATED',
            entityType: 'SETTLEMENT',
            entityId: created.id,
            before: null,
            after: {
              id: created.id,
              fromUserId: input.fromUserId,
              toUserId: input.toUserId,
              amountPaise: input.amountPaise,
              settledOn: input.settledOn,
              note: input.note,
            },
          },
        };
      },
    });
  }

  async voidSettlement(input: VoidSettlementInput): Promise<ActionResult<{ id: string }>> {
    return runFinancialMutation({
      actorUserId: input.actorUserId,
      groupId: input.groupId,
      requestId: input.requestId,
      work: async (tx, actor) => {
        const existing = await tx.settlement.findFirst({
          where: { id: input.settlementId, groupId: input.groupId },
        });
        if (!existing) {
          return {
            ok: false,
            result: fail('VALIDATION_FAILED', 'Settlement not found.'),
          };
        }
        if (existing.archivedAt !== null) {
          return {
            ok: false,
            result: fail(
              'VALIDATION_FAILED',
              'This settlement was archived with its expenses. Restore them first.',
            ),
          };
        }

        const activePartyCount = await tx.groupMember.count({
          where: {
            groupId: input.groupId,
            status: 'ACTIVE',
            userId: { in: [existing.fromUserId, existing.toUserId] },
          },
        });

        const decision = canVoidSettlement(actor, {
          fromUserId: existing.fromUserId,
          toUserId: existing.toUserId,
          voidedAt: existing.voidedAt,
          bothPartiesActive: activePartyCount === 2,
        });
        if (!decision.allowed) {
          return {
            ok: false,
            result: fail(decision.code, decision.message),
          };
        }

        const updated = await tx.settlement.update({
          where: { id: existing.id },
          data: {
            voidedAt: input.now,
            voidedBy: input.actorUserId,
            voidReason: input.voidReason,
          },
        });

        return {
          ok: true,
          data: { id: updated.id },
          audit: {
            action: 'SETTLEMENT_VOIDED',
            entityType: 'SETTLEMENT',
            entityId: updated.id,
            before: {
              id: existing.id,
              fromUserId: existing.fromUserId,
              toUserId: existing.toUserId,
              amountPaise: existing.amountPaise,
              settledOn: utcDateToDateString(existing.settledOn),
              note: existing.note,
              voidedAt: null,
            },
            after: {
              id: updated.id,
              fromUserId: existing.fromUserId,
              toUserId: existing.toUserId,
              amountPaise: existing.amountPaise,
              settledOn: utcDateToDateString(existing.settledOn),
              note: existing.note,
              voidedAt: updated.voidedAt?.toISOString() ?? input.now.toISOString(),
              voidedBy: input.actorUserId,
              voidReason: input.voidReason,
            },
          },
        };
      },
    });
  }

  async listSettlements(
    groupId: string,
    actorUserId: string,
  ): Promise<ActionResult<SettlementItem[]>> {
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

    const rows = await prisma.settlement.findMany({
      where: { groupId },
      include: {
        payer: { include: { user: { select: { name: true } } } },
        payee: { include: { user: { select: { name: true } } } },
        voider: { select: { name: true } },
      },
      orderBy: [{ settledOn: 'desc' }, { createdAt: 'desc' }],
    });

    return ok(
      rows.map((r) => ({
        id: r.id,
        groupId: r.groupId,
        fromUserId: r.fromUserId,
        fromName: r.payer.user.name,
        toUserId: r.toUserId,
        toName: r.payee.user.name,
        amountPaise: r.amountPaise,
        settledOn: utcDateToDateString(r.settledOn),
        note: r.note,
        createdBy: r.createdBy,
        createdAt: r.createdAt,
        voidedAt: r.voidedAt,
        voidedBy: r.voidedBy,
        voidedByName: r.voider?.name ?? null,
        voidReason: r.voidReason,
        archivedAt: r.archivedAt,
      })),
    );
  }
}
