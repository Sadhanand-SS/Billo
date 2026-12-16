import { describe, expect, it } from 'vitest';
import type { MembershipSnapshot } from '../policies/group-policies';
import {
  canRecordSettlement,
  canVoidSettlement,
  maxSettlementAllowedPaise,
  validateSettlement,
} from './settlement-rules';

const gid = '00000000-0000-4000-8000-000000000001';

const activeMember = (userId: string): MembershipSnapshot => ({
  groupId: gid,
  userId,
  role: 'MEMBER',
  status: 'ACTIVE',
});

const leftMember = (userId: string): MembershipSnapshot => ({
  groupId: gid,
  userId,
  role: 'MEMBER',
  status: 'LEFT',
});

describe('settlement domain rules (OD-5a, OD-6a, OD-7a)', () => {
  const now = new Date('2026-12-15T12:00:00.000Z');

  it('OD-6a: allows either payer or payee to record, rejects third party or non-active actor', () => {
    expect(canRecordSettlement(activeMember('u1'), 'u1', 'u2')).toEqual({ allowed: true });
    expect(canRecordSettlement(activeMember('u2'), 'u1', 'u2')).toEqual({ allowed: true });

    const thirdParty = canRecordSettlement(activeMember('u3'), 'u1', 'u2');
    expect(thirdParty.allowed).toBe(false);
    if (!thirdParty.allowed) expect(thirdParty.code).toBe('FORBIDDEN');

    const former = canRecordSettlement(leftMember('u1'), 'u1', 'u2');
    expect(former.allowed).toBe(false);
    if (!former.allowed) expect(former.code).toBe('NOT_A_MEMBER');
  });

  it('OD-7a & RC-06: allows either party to void once when both active, rejects third party, voided, or departed party', () => {
    const live = {
      fromUserId: 'u1',
      toUserId: 'u2',
      voidedAt: null,
      bothPartiesActive: true,
    };
    expect(canVoidSettlement(activeMember('u1'), live)).toEqual({ allowed: true });
    expect(canVoidSettlement(activeMember('u2'), live)).toEqual({ allowed: true });

    const third = canVoidSettlement(activeMember('u3'), live);
    expect(third.allowed).toBe(false);
    if (!third.allowed) expect(third.code).toBe('FORBIDDEN');

    const alreadyVoided = canVoidSettlement(activeMember('u1'), {
      ...live,
      voidedAt: new Date('2026-12-15T12:01:00.000Z'),
    });
    expect(alreadyVoided.allowed).toBe(false);
    if (!alreadyVoided.allowed) expect(alreadyVoided.code).toBe('VALIDATION_FAILED');

    const formerCounterparty = canVoidSettlement(activeMember('u1'), {
      ...live,
      bothPartiesActive: false,
    });
    expect(formerCounterparty.allowed).toBe(false);
    if (!formerCounterparty.allowed) expect(formerCounterparty.code).toBe('FORMER_MEMBER_AFFECTED');
  });

  it('OD-5a: enforces different active parties, valid date/amount, and net-authoritative cap', () => {
    expect(maxSettlementAllowedPaise(-125_000, 191_667)).toBe(125_000);
    expect(maxSettlementAllowedPaise(10_000, 50_000)).toBe(0);
    expect(maxSettlementAllowedPaise(-50_000, 0)).toBe(0);

    // Partial settlement within cap passes
    expect(
      validateSettlement({
        fromUserId: 'dev',
        toUserId: 'bharat',
        fromMember: activeMember('dev'),
        toMember: activeMember('bharat'),
        payerNetPaise: -125_000,
        payeeNetPaise: 191_667,
        amountPaise: 50_000,
        settledOn: '2026-12-15',
        now,
      }),
    ).toEqual({ allowed: true });

    // Exceeding cap fails
    const overCap = validateSettlement({
      fromUserId: 'dev',
      toUserId: 'bharat',
      fromMember: activeMember('dev'),
      toMember: activeMember('bharat'),
      payerNetPaise: -125_000,
      payeeNetPaise: 191_667,
      amountPaise: 125_001,
      settledOn: '2026-12-15',
      now,
    });
    expect(overCap.allowed).toBe(false);
    if (!overCap.allowed) expect(overCap.code).toBe('SETTLEMENT_EXCEEDS_BALANCE');

    // Same party fails
    const sameParty = validateSettlement({
      fromUserId: 'dev',
      toUserId: 'dev',
      fromMember: activeMember('dev'),
      toMember: activeMember('dev'),
      payerNetPaise: -10_000,
      payeeNetPaise: 10_000,
      amountPaise: 5_000,
      settledOn: '2026-12-15',
      now,
    });
    expect(sameParty.allowed).toBe(false);
    if (!sameParty.allowed) expect(sameParty.code).toBe('SAME_PARTY');

    // Former member fails (INV-7)
    const inactive = validateSettlement({
      fromUserId: 'dev',
      toUserId: 'bharat',
      fromMember: leftMember('dev'),
      toMember: activeMember('bharat'),
      payerNetPaise: -10_000,
      payeeNetPaise: 10_000,
      amountPaise: 5_000,
      settledOn: '2026-12-15',
      now,
    });
    expect(inactive.allowed).toBe(false);
    if (!inactive.allowed) expect(inactive.code).toBe('MEMBER_NOT_ACTIVE');

    // Future date fails
    const future = validateSettlement({
      fromUserId: 'dev',
      toUserId: 'bharat',
      fromMember: activeMember('dev'),
      toMember: activeMember('bharat'),
      payerNetPaise: -10_000,
      payeeNetPaise: 10_000,
      amountPaise: 5_000,
      settledOn: '2026-12-20',
      now,
    });
    expect(future.allowed).toBe(false);
    if (!future.allowed) expect(future.code).toBe('VALIDATION_FAILED');
  });
});
