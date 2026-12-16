import type { ActionResult } from '@/application/errors';

export type SettlementItem = {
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
  createdAt: Date;
  voidedAt: Date | null;
  voidedBy: string | null;
  voidedByName: string | null;
  voidReason: string | null;
  archivedAt: Date | null;
};

export type CreateSettlementInput = {
  groupId: string;
  actorUserId: string;
  fromUserId: string;
  toUserId: string;
  amountPaise: number;
  settledOn: string;
  note: string | null;
  idempotencyKey: string;
  confirmDuplicate: boolean;
  now: Date;
  requestId: string;
};

export type VoidSettlementInput = {
  groupId: string;
  settlementId: string;
  actorUserId: string;
  voidReason: string;
  now: Date;
  requestId: string;
};

export interface SettlementRepositoryPort {
  createSettlement(
    input: CreateSettlementInput,
  ): Promise<ActionResult<{ id: string; replayed: boolean }>>;
  voidSettlement(input: VoidSettlementInput): Promise<ActionResult<{ id: string }>>;
  listSettlements(
    groupId: string,
    actorUserId: string,
  ): Promise<ActionResult<SettlementItem[]>>;
}
