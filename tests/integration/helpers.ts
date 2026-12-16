import crypto from 'node:crypto';
import { toPaise } from '@/domain/money/paise';
import { computeEqualSplit } from '@/domain/splits/split-engine';
import { NodeTokenCrypto } from '@/infrastructure/crypto/node-crypto';
import { prisma } from '@/infrastructure/db/prisma';
import { PrismaAnalyticsRepository } from '@/infrastructure/analytics/prisma-analytics-repo';
import { PrismaExpenseRepository } from '@/infrastructure/expenses/prisma-expense-repo';
import { PrismaGroupRepository } from '@/infrastructure/groups/prisma-group-repo';
import { PrismaInvitationRepository } from '@/infrastructure/groups/prisma-invitation-repo';
import { PrismaLedgerRepository } from '@/infrastructure/ledger/prisma-ledger-repo';
import { PrismaSettlementRepository } from '@/infrastructure/settlements/prisma-settlement-repo';

export const testRepos = {
  groups: new PrismaGroupRepository(),
  invitations: new PrismaInvitationRepository(),
  expenses: new PrismaExpenseRepository(),
  settlements: new PrismaSettlementRepository(),
  ledger: new PrismaLedgerRepository(),
  analytics: new PrismaAnalyticsRepository(),
  tokenCrypto: new NodeTokenCrypto(),
};

export function uuid(): string {
  return crypto.randomUUID();
}

export async function seedUser(namePrefix = 'Friend'): Promise<{
  id: string;
  name: string;
  email: string;
}> {
  const id = uuid();
  const suffix = id.slice(0, 8);
  const name = `${namePrefix} ${suffix}`;
  const email = `int-${suffix}-${crypto.randomBytes(3).toString('hex')}@billo.test`;

  await prisma.user.create({
    data: {
      id,
      name,
      email,
      emailVerified: true,
    },
  });

  return { id, name, email };
}

export async function seedGroupWithMembers(memberNames: string[]): Promise<{
  groupId: string;
  owner: { id: string; name: string; email: string };
  members: Array<{ id: string; name: string; email: string }>;
}> {
  if (memberNames.length < 1) {
    throw new Error('seedGroupWithMembers requires at least 1 member.');
  }
  const now = new Date('2026-12-15T10:00:00Z');
  const users = await Promise.all(memberNames.map((n) => seedUser(n)));
  const owner = users[0]!;

  const created = await testRepos.groups.createGroup({
    name: `Group ${uuid().slice(0, 8)}`,
    description: 'Integration test group',
    actorUserId: owner.id,
    requestId: uuid(),
    now,
  });
  if (!created.ok) {
    throw new Error(`Failed seeding group: ${created.message}`);
  }

  for (const member of users.slice(1)) {
    const rawToken = testRepos.tokenCrypto.generateOpaqueToken();
    const tokenHash = testRepos.tokenCrypto.sha256Hex(rawToken);
    const inv = await testRepos.invitations.createInvitation({
      groupId: created.data.id,
      actorUserId: owner.id,
      tokenHash,
      expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
      maxUses: 1,
      inviteeEmail: null,
      requestId: uuid(),
      now,
    });
    if (!inv.ok) {
      throw new Error(`Failed creating invitation: ${inv.message}`);
    }
    const accepted = await testRepos.invitations.acceptInvitation({
      tokenHash,
      actorUserId: member.id,
      requestId: uuid(),
      now,
    });
    if (!accepted.ok) {
      throw new Error(`Failed accepting invitation: ${accepted.message}`);
    }
  }

  return {
    groupId: created.data.id,
    owner,
    members: users,
  };
}

export function buildEqualSplits(amountPaise: number, participantUserIds: string[]) {
  const res = computeEqualSplit(toPaise(amountPaise), participantUserIds);
  if (!res.ok) {
    throw new Error(`Invalid equal split inputs: ${res.message}`);
  }
  return res.splits;
}

export async function netsOf(groupId: string, viewerUserId: string): Promise<Record<string, number>> {
  const ledger = await testRepos.ledger.getGroupLedger(groupId, viewerUserId);
  if (!ledger.ok) {
    throw new Error(`Failed loading ledger nets: ${ledger.message}`);
  }
  const result: Record<string, number> = {};
  for (const m of ledger.data.members) {
    result[m.userId] = m.netPaise;
  }
  return result;
}

export async function disconnectPrismaAfterTests(): Promise<void> {
  await prisma.$disconnect();
}
