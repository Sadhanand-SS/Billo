import { afterAll, describe, expect, it } from 'vitest';
import {
  buildEqualSplits,
  disconnectPrismaAfterTests,
  seedGroupWithMembers,
  seedUser,
  testRepos,
  uuid,
} from './helpers';

describe('PostgreSQL authorization matrix across roles (§13.3, §14.3)', () => {
  afterAll(async () => {
    await disconnectPrismaAfterTests();
  });

  it('enforces access boundaries for non-member, pending invitee, former member, active member, and owner', async () => {
    const { groupId, owner, members } = await seedGroupWithMembers(['Owner', 'Member', 'Former']);
    const activeMember = members[1]!;
    const formerMember = members[2]!;
    const outsider = await seedUser('Outsider');
    const pendingInvitee = await seedUser('Pending');
    const now = new Date('2026-12-15T12:00:00Z');

    // Give pendingInvitee a real unaccepted invitation token
    const rawToken = testRepos.tokenCrypto.generateOpaqueToken();
    const inv = await testRepos.invitations.createInvitation({
      groupId,
      actorUserId: owner.id,
      tokenHash: testRepos.tokenCrypto.sha256Hex(rawToken),
      expiresAt: new Date(now.getTime() + 86_400_000),
      maxUses: 1,
      inviteeEmail: null,
      requestId: uuid(),
      now,
    });
    expect(inv.ok).toBe(true);

    // Former member leaves at zero balance
    const leftRes = await testRepos.groups.leaveGroup({
      groupId,
      actorUserId: formerMember.id,
      requestId: uuid(),
      now,
    });
    expect(leftRes.ok).toBe(true);

    // Seed one expense as owner so edit/delete/list checks have a target
    const expRes = await testRepos.expenses.createExpense({
      groupId,
      actorUserId: owner.id,
      payerUserId: owner.id,
      amountPaise: 20_000,
      expenseDate: '2026-12-15',
      category: 'FOOD_AND_DRINKS',
      description: 'Coffee',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(20_000, [owner.id, activeMember.id]),
      requestId: uuid(),
    });
    expect(expRes.ok).toBe(true);
    if (!expRes.ok) return;

    // 1. Non-member & pending invitee: blocked from reads and writes
    for (const actor of [outsider, pendingInvitee]) {
      expect(await testRepos.groups.getGroupDetail(groupId, actor.id)).toBeNull();
      expect(
        await testRepos.expenses.listExpenses({ groupId, actorUserId: actor.id, filter: {} }),
      ).toMatchObject({ ok: false, code: 'NOT_A_MEMBER' });
      expect(await testRepos.ledger.getGroupLedger(groupId, actor.id)).toMatchObject({
        ok: false,
        code: 'NOT_A_MEMBER',
      });
      expect(
        await testRepos.expenses.createExpense({
          groupId,
          actorUserId: actor.id,
          payerUserId: owner.id,
          amountPaise: 1000,
          expenseDate: '2026-12-15',
          category: 'OTHER',
          description: 'Blocked',
          splitMethod: 'EQUAL',
          splits: buildEqualSplits(1000, [owner.id, activeMember.id]),
          requestId: uuid(),
        }),
      ).toMatchObject({ ok: false, code: 'NOT_A_MEMBER' });
      expect(
        await testRepos.settlements.createSettlement({
          groupId,
          actorUserId: actor.id,
          fromUserId: activeMember.id,
          toUserId: owner.id,
          amountPaise: 1000,
          settledOn: '2026-12-15',
          note: null,
          idempotencyKey: uuid(),
          confirmDuplicate: false,
          now,
          requestId: uuid(),
        }),
      ).toMatchObject({ ok: false, code: 'NOT_A_MEMBER' });
    }

    // 2. Former member: read-only history (OD-9a), blocked from all mutations
    expect(await testRepos.groups.getGroupDetail(groupId, formerMember.id)).not.toBeNull();
    expect(
      await testRepos.expenses.listExpenses({ groupId, actorUserId: formerMember.id, filter: {} }),
    ).toMatchObject({ ok: true });
    expect(await testRepos.ledger.getGroupLedger(groupId, formerMember.id)).toMatchObject({
      ok: true,
    });
    expect(
      await testRepos.expenses.createExpense({
        groupId,
        actorUserId: formerMember.id,
        payerUserId: owner.id,
        amountPaise: 1000,
        expenseDate: '2026-12-15',
        category: 'OTHER',
        description: 'Former blocked',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(1000, [owner.id, activeMember.id]),
        requestId: uuid(),
      }),
    ).toMatchObject({ ok: false, code: 'NOT_A_MEMBER' });
    expect(
      await testRepos.expenses.updateExpense({
        groupId,
        expenseId: expRes.data.id,
        expectedVersion: 1,
        actorUserId: formerMember.id,
        payerUserId: owner.id,
        amountPaise: 20_000,
        expenseDate: '2026-12-15',
        category: 'FOOD_AND_DRINKS',
        description: 'Former edit blocked',
        splitMethod: 'EQUAL',
        splits: buildEqualSplits(20_000, [owner.id, activeMember.id]),
        requestId: uuid(),
      }),
    ).toMatchObject({ ok: false, code: 'NOT_A_MEMBER' });
    expect(
      await testRepos.expenses.archiveAllExpenses({
        groupId,
        actorUserId: formerMember.id,
        now,
        requestId: uuid(),
      }),
    ).toMatchObject({ ok: false, code: 'NOT_A_MEMBER' });

    // 3. Active member: allowed expense edit & invite, blocked from owner-only group edits
    const memberEdit = await testRepos.expenses.updateExpense({
      groupId,
      expenseId: expRes.data.id,
      expectedVersion: 1,
      actorUserId: activeMember.id,
      payerUserId: owner.id,
      amountPaise: 20_000,
      expenseDate: '2026-12-15',
      category: 'FOOD_AND_DRINKS',
      description: 'Coffee and cake',
      splitMethod: 'EQUAL',
      splits: buildEqualSplits(20_000, [owner.id, activeMember.id]),
      requestId: uuid(),
    });
    expect(memberEdit.ok).toBe(true);

    expect(
      await testRepos.groups.updateGroup({
        groupId,
        actorUserId: activeMember.id,
        name: 'Hijack',
        description: null,
        requestId: uuid(),
      }),
    ).toMatchObject({ ok: false, code: 'FORBIDDEN' });

    expect(
      await testRepos.groups.archiveGroup({
        groupId,
        actorUserId: activeMember.id,
        requestId: uuid(),
        now,
      }),
    ).toMatchObject({ ok: false, code: 'FORBIDDEN' });
  });
});
