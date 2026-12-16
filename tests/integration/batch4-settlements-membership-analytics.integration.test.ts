import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '@/infrastructure/db/prisma';
import {
  buildEqualSplits,
  disconnectPrismaAfterTests,
  netsOf,
  seedGroupWithMembers,
  seedUser,
  testRepos,
  uuid,
} from './helpers';

const NOW = new Date('2026-12-15T12:00:00Z');

describe('Batch 4 PostgreSQL compliance: Settlements, Membership, and Outstanding Figure', () => {
  afterAll(async () => {
    await disconnectPrismaAfterTests();
  });

  it('RC-06: blocks voiding settlements involving LEFT or REMOVED counterparties until re-invited', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;

    const e = await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 100_000,
      expenseDate: '2026-12-15',
      category: 'FOOD_AND_DRINKS',
      description: 'Shared meal',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });
    expect(e.ok).toBe(true);

    const s = await testRepos.settlements.createSettlement({
      groupId,
      actorUserId: bharat.id,
      fromUserId: bharat.id,
      toUserId: owner.id,
      amountPaise: 50_000,
      settledOn: '2026-12-15',
      note: 'Initial pay',
      idempotencyKey: uuid(),
      confirmDuplicate: false,
      now: NOW,
      requestId: uuid(),
    });
    if (!s.ok) throw new Error('s failed');

    // Remove Bharat once balance is ₹0.00
    const removed = await testRepos.groups.removeMember({
      groupId,
      actorUserId: owner.id,
      targetUserId: bharat.id,
      requestId: uuid(),
      now: NOW,
    });
    expect(removed.ok).toBe(true);

    const auditsBefore = await prisma.auditEvent.count({ where: { groupId } });
    const blockedVoid = await testRepos.settlements.voidSettlement({
      groupId,
      settlementId: s.data.id,
      actorUserId: owner.id,
      voidReason: 'Try void after removal',
      now: NOW,
      requestId: uuid(),
    });
    expect(blockedVoid).toMatchObject({ ok: false, code: 'FORMER_MEMBER_AFFECTED' });
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 0, [bharat.id]: 0 });
    expect(await prisma.auditEvent.count({ where: { groupId } })).toBe(auditsBefore);

    // Owner creates a fresh invitation and Bharat rejoins; voiding now succeeds cleanly
    const rawToken = testRepos.tokenCrypto.generateOpaqueToken();
    const tokenHash = testRepos.tokenCrypto.sha256Hex(rawToken);
    const reinvite = await testRepos.invitations.createInvitation({
      groupId,
      actorUserId: owner.id,
      tokenHash,
      expiresAt: new Date(NOW.getTime() + 86_400_000),
      maxUses: 1,
      inviteeEmail: null,
      requestId: uuid(),
      now: NOW,
    });
    expect(reinvite.ok).toBe(true);
    const rejoined = await testRepos.invitations.acceptInvitation({
      tokenHash,
      actorUserId: bharat.id,
      requestId: uuid(),
      now: NOW,
    });
    expect(rejoined.ok).toBe(true);

    const allowedVoid = await testRepos.settlements.voidSettlement({
      groupId,
      settlementId: s.data.id,
      actorUserId: owner.id,
      voidReason: 'Void after re-joining',
      now: NOW,
      requestId: uuid(),
    });
    expect(allowedVoid).toEqual({ ok: true, data: { id: s.data.id } });
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 50_000, [bharat.id]: -50_000 });
  });

  it('RC-32: replays identical idempotency payloads cleanly and rejects mismatched payloads naming recorded amount', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;

    await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 100_000,
      expenseDate: '2026-12-15',
      category: 'OTHER',
      description: 'Trip',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });

    const idemKey = uuid();
    const first = await testRepos.settlements.createSettlement({
      groupId,
      actorUserId: bharat.id,
      fromUserId: bharat.id,
      toUserId: owner.id,
      amountPaise: 25_000,
      settledOn: '2026-12-15',
      note: 'UPI',
      idempotencyKey: idemKey,
      confirmDuplicate: false,
      now: NOW,
      requestId: uuid(),
    });
    expect(first.ok).toBe(true);

    // Exact replay returns existing record with replayed: true
    const replay = await testRepos.settlements.createSettlement({
      groupId,
      actorUserId: bharat.id,
      fromUserId: bharat.id,
      toUserId: owner.id,
      amountPaise: 25_000,
      settledOn: '2026-12-15',
      note: 'UPI',
      idempotencyKey: idemKey,
      confirmDuplicate: false,
      now: NOW,
      requestId: uuid(),
    });
    expect(replay.ok).toBe(true);
    if (first.ok && replay.ok) {
      expect(replay.data).toEqual({ id: first.data.id, replayed: true });
    }

    // Reusing key with a different amount must fail naming ₹250.00
    const diffAmount = await testRepos.settlements.createSettlement({
      groupId,
      actorUserId: bharat.id,
      fromUserId: bharat.id,
      toUserId: owner.id,
      amountPaise: 15_000,
      settledOn: '2026-12-15',
      note: 'Lowered',
      idempotencyKey: idemKey,
      confirmDuplicate: false,
      now: NOW,
      requestId: uuid(),
    });
    expect(diffAmount).toMatchObject({ ok: false, code: 'VALIDATION_FAILED' });
    if (!diffAmount.ok) {
      expect(diffAmount.message).toContain('₹250.00');
    }

    // Reusing key with a different settledOn date must also fail
    const diffDate = await testRepos.settlements.createSettlement({
      groupId,
      actorUserId: bharat.id,
      fromUserId: bharat.id,
      toUserId: owner.id,
      amountPaise: 25_000,
      settledOn: '2026-12-14',
      note: 'Different date',
      idempotencyKey: idemKey,
      confirmDuplicate: false,
      now: NOW,
      requestId: uuid(),
    });
    expect(diffDate).toMatchObject({ ok: false, code: 'VALIDATION_FAILED' });

    expect(await prisma.settlement.count({ where: { groupId } })).toBe(1);
    expect(await prisma.auditEvent.count({ where: { groupId, action: 'SETTLEMENT_CREATED' } })).toBe(1);
    expect(await netsOf(groupId, owner.id)).toEqual({ [owner.id]: 25_000, [bharat.id]: -25_000 });
  });

  it('RC-21: revokes departing or removed member invitations cleanly including under concurrent race', async () => {
    // 1. Removed member's 5-use invitation link is revoked atomically in removeMember
    {
      const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
      const bharat = members[1]!;

      const bharatRawToken = testRepos.tokenCrypto.generateOpaqueToken();
      const bharatTokenHash = testRepos.tokenCrypto.sha256Hex(bharatRawToken);
      const bharatInvite = await testRepos.invitations.createInvitation({
        groupId,
        actorUserId: bharat.id,
        tokenHash: bharatTokenHash,
        expiresAt: new Date(NOW.getTime() + 86_400_000),
        maxUses: 5,
        inviteeEmail: null,
        requestId: uuid(),
        now: NOW,
      });
      expect(bharatInvite.ok).toBe(true);

      // Owner also has an open invite link that must remain unaffected
      const ownerRawToken = testRepos.tokenCrypto.generateOpaqueToken();
      const ownerTokenHash = testRepos.tokenCrypto.sha256Hex(ownerRawToken);
      const ownerInvite = await testRepos.invitations.createInvitation({
        groupId,
        actorUserId: owner.id,
        tokenHash: ownerTokenHash,
        expiresAt: new Date(NOW.getTime() + 86_400_000),
        maxUses: 5,
        inviteeEmail: null,
        requestId: uuid(),
        now: NOW,
      });
      expect(ownerInvite.ok).toBe(true);

      const removed = await testRepos.groups.removeMember({
        groupId,
        actorUserId: owner.id,
        targetUserId: bharat.id,
        requestId: uuid(),
        now: NOW,
      });
      expect(removed.ok).toBe(true);

      // Bharat tries to rejoin using their own old link -> refused!
      const selfRejoin = await testRepos.invitations.acceptInvitation({
        tokenHash: bharatTokenHash,
        actorUserId: bharat.id,
        requestId: uuid(),
        now: NOW,
      });
      expect(selfRejoin).toMatchObject({ ok: false, code: 'INVITATION_INVALID' });

      const invRow = await prisma.invitation.findUnique({ where: { tokenHash: bharatTokenHash } });
      expect(invRow?.revokedAt).not.toBeNull();
      expect(invRow?.revokedBy).toBe(owner.id);

      // Owner's link remains active and works when another active member invites Bharat back (A-12)
      const ownerRow = await prisma.invitation.findUnique({ where: { tokenHash: ownerTokenHash } });
      expect(ownerRow?.revokedAt).toBeNull();
      const invitedBack = await testRepos.invitations.acceptInvitation({
        tokenHash: ownerTokenHash,
        actorUserId: bharat.id,
        requestId: uuid(),
        now: NOW,
      });
      expect(invitedBack.ok).toBe(true);
    }

    // 2. Voluntary leaveGroup also revokes the departing member's open invitations; concurrent accept cannot bypass
    {
      const { groupId, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
      const bharat = members[1]!;

      const rawToken = testRepos.tokenCrypto.generateOpaqueToken();
      const tokenHash = testRepos.tokenCrypto.sha256Hex(rawToken);
      await testRepos.invitations.createInvitation({
        groupId,
        actorUserId: bharat.id,
        tokenHash,
        expiresAt: new Date(NOW.getTime() + 86_400_000),
        maxUses: 5,
        inviteeEmail: null,
        requestId: uuid(),
        now: NOW,
      });

      const outsiderUser = await seedUser('Outsider');

      const [leftRes, acceptRes] = await Promise.all([
        testRepos.groups.leaveGroup({
          groupId,
          actorUserId: bharat.id,
          requestId: uuid(),
          now: NOW,
        }),
        testRepos.invitations.acceptInvitation({
          tokenHash,
          actorUserId: outsiderUser.id,
          requestId: uuid(),
          now: NOW,
        }),
      ]);

      expect(leftRes.ok).toBe(true);
      const invAfter = await prisma.invitation.findUnique({ where: { tokenHash } });
      expect(invAfter?.revokedAt).not.toBeNull();

      // If accept ran after leave inside group lock, it was rejected; post-leave accept is always rejected
      if (!acceptRes.ok) {
        expect(acceptRes.code).toBe('INVITATION_INVALID');
      }
      const postLeaveAccept = await testRepos.invitations.acceptInvitation({
        tokenHash,
        actorUserId: bharat.id,
        requestId: uuid(),
        now: NOW,
      });
      expect(postLeaveAccept).toMatchObject({ ok: false, code: 'INVITATION_INVALID' });
    }
  });

  it('RC-10: getAnalyticsReport computes Outstanding now (all time) equal to group ledger suggestions under filters and archive exclusions', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Asha', 'Bharat']);
    const bharat = members[1]!;

    // Last month unsettled expense: Bharat owes Asha ₹500
    await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 100_000,
      expenseDate: '2026-11-15',
      category: 'STAY',
      description: 'Nov hotel',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(100_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });

    // This month expense (Bharat owes Asha ₹200) + full settlement of this month's ₹200
    await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 40_000,
      expenseDate: '2026-12-05',
      category: 'FOOD_AND_DRINKS',
      description: 'Dec lunch',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(40_000, [owner.id, bharat.id]),
      requestId: uuid(),
    });
    await testRepos.settlements.createSettlement({
      groupId,
      actorUserId: bharat.id,
      fromUserId: bharat.id,
      toUserId: owner.id,
      amountPaise: 20_000,
      settledOn: '2026-12-06',
      note: 'Paid Dec lunch',
      idempotencyKey: uuid(),
      confirmDuplicate: false,
      now: NOW,
      requestId: uuid(),
    });

    const ledger = await testRepos.ledger.getGroupLedger(groupId, owner.id);
    if (!ledger.ok) throw new Error('ledger failed');
    const ledgerOutstanding = ledger.data.suggestions.reduce((sum, s) => sum + s.amountPaise, 0);
    expect(ledgerOutstanding).toBe(50_000);

    // Filtered analytics (December + FOOD_AND_DRINKS only): filtered spend is ₹400, settled ₹200,
    // but Outstanding now (all time) MUST still equal ₹500 matching the ledger!
    const report = await testRepos.analytics.getAnalyticsReport({
      actorUserId: owner.id,
      criteria: {
        groupId,
        fromDate: '2026-12-01',
        toDate: '2026-12-31',
        categories: ['FOOD_AND_DRINKS'],
      },
    });
    expect(report.ok).toBe(true);
    if (report.ok) {
      expect(report.data.totalSpendingPaise).toBe(40_000);
      expect(report.data.totalSettledPaise).toBe(20_000);
      expect(report.data.remainingToSettlePaise).toBe(ledgerOutstanding);
      const remSlice = report.data.settlementSlices.find((s) => s.kind === 'REMAINING');
      expect(remSlice?.label).toBe('Outstanding now (all time)');
      expect(remSlice?.amountPaise).toBe(ledgerOutstanding);
    }
  });
});
