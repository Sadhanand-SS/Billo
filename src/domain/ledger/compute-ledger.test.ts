import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { toPaise } from '../money/paise';
import { validateSettlement } from '../settlement/settlement-rules';
import { computeEqualSplit } from '../splits/split-engine';
import { computeLedger, suggestSettlements } from './compute-ledger';

describe('computeLedger and suggestSettlements (§6.5, §6.6, §14.2)', () => {
  it('matches the Goa Trip golden fixture (§6.5, §6.6)', () => {
    const ledger = computeLedger(
      ['asha', 'bharat', 'chitra', 'dev'],
      [
        {
          payerUserId: 'asha',
          amountPaise: 100_000,
          splits: [
            { userId: 'asha', sharePaise: 33_334 },
            { userId: 'bharat', sharePaise: 33_333 },
            { userId: 'chitra', sharePaise: 33_333 },
          ],
        },
        {
          payerUserId: 'bharat',
          amountPaise: 300_000,
          splits: [
            { userId: 'asha', sharePaise: 75_000 },
            { userId: 'bharat', sharePaise: 75_000 },
            { userId: 'chitra', sharePaise: 75_000 },
            { userId: 'dev', sharePaise: 75_000 },
          ],
        },
        {
          payerUserId: 'chitra',
          amountPaise: 60_000,
          splits: [
            { userId: 'asha', sharePaise: 10_000 },
            { userId: 'dev', sharePaise: 50_000 },
          ],
        },
      ],
    );

    expect(ledger.totalSpendingPaise).toBe(460_000);
    expect(ledger.members.get('asha')).toEqual({
      userId: 'asha',
      paidPaise: 100_000,
      sharePaise: 118_334,
      netPaise: -18_334,
    });
    expect(ledger.members.get('bharat')?.netPaise).toBe(191_667);
    expect(ledger.members.get('chitra')?.netPaise).toBe(-48_333);
    expect(ledger.members.get('dev')?.netPaise).toBe(-125_000);

    expect(ledger.suggestions).toEqual([
      { fromUserId: 'dev', toUserId: 'bharat', amountPaise: 125_000 },
      { fromUserId: 'chitra', toUserId: 'bharat', amountPaise: 48_333 },
      { fromUserId: 'asha', toUserId: 'bharat', amountPaise: 18_334 },
    ]);

    expect(ledger.pairs).toEqual([
      { debtorUserId: 'asha', creditorUserId: 'bharat', amountPaise: 41_667 },
      { debtorUserId: 'chitra', creditorUserId: 'asha', amountPaise: 23_333 },
      { debtorUserId: 'chitra', creditorUserId: 'bharat', amountPaise: 75_000 },
      { debtorUserId: 'dev', creditorUserId: 'bharat', amountPaise: 75_000 },
      { debtorUserId: 'dev', creditorUserId: 'chitra', amountPaise: 50_000 },
    ]);
  });

  it('matches the greedy counter-example (§6.6) and zeroes all nets', () => {
    const nets = new Map([
      ['A', toPaise(40_000)],
      ['B', toPaise(30_000)],
      ['C', toPaise(20_000)],
      ['D', toPaise(-40_000)],
      ['E', toPaise(-50_000)],
    ]);
    const suggestions = suggestSettlements(nets);
    expect(suggestions.length).toBeLessThanOrEqual(4);
    for (const s of suggestions) {
      nets.set(s.fromUserId, toPaise(nets.get(s.fromUserId)! + s.amountPaise));
      nets.set(s.toUserId, toPaise(nets.get(s.toUserId)! - s.amountPaise));
    }
    for (const v of nets.values()) {
      expect(v).toBe(0);
    }
  });

  it('property: INV-4, INV-10 permutation invariance, and suggestions zero all nets', () => {
    const users = ['u1', 'u2', 'u3', 'u4', 'u5'];
    const expenseArb = fc.record({
      payerIndex: fc.integer({ min: 0, max: 4 }),
      amount: fc.integer({ min: 100, max: 500_000 }),
      participantMask: fc.integer({ min: 1, max: 31 }),
    });

    fc.assert(
      fc.property(fc.array(expenseArb, { minLength: 1, maxLength: 15 }), (raw) => {
        const expenses = raw.map((r) => {
          const participants = users.filter((_, idx) => (r.participantMask & (1 << idx)) !== 0);
          const split = computeEqualSplit(toPaise(r.amount), participants);
          if (!split.ok) throw new Error('unexpected split failure');
          return {
            payerUserId: users[r.payerIndex]!,
            amountPaise: r.amount,
            splits: split.splits.map((s) => ({ userId: s.userId, sharePaise: s.sharePaise })),
          };
        });

        const forward = computeLedger(users, expenses);
        const reversed = computeLedger(users, [...expenses].reverse());

        // INV-10: permutation invariance
        expect(forward.members).toEqual(reversed.members);
        expect(forward.pairs).toEqual(reversed.pairs);
        expect(forward.suggestions).toEqual(reversed.suggestions);

        // Pair balance conservation (§14.2): net(member) = sum over pairs (owed to member - owed by member)
        const netFromPairs = new Map<string, number>();
        for (const p of forward.pairs) {
          netFromPairs.set(p.debtorUserId, (netFromPairs.get(p.debtorUserId) ?? 0) - p.amountPaise);
          netFromPairs.set(
            p.creditorUserId,
            (netFromPairs.get(p.creditorUserId) ?? 0) + p.amountPaise,
          );
        }
        for (const u of users) {
          expect(netFromPairs.get(u) ?? 0).toBe(forward.members.get(u)!.netPaise);
        }

        // INV-4 & INV-12: sum of nets = 0, sum paid = sum share = total
        let netSum = 0;
        let paidSum = 0;
        let shareSum = 0;
        const applied = new Map<string, number>();
        for (const m of forward.members.values()) {
          netSum += m.netPaise;
          paidSum += m.paidPaise;
          shareSum += m.sharePaise;
          applied.set(m.userId, m.netPaise);
        }
        expect(netSum).toBe(0);
        expect(paidSum).toBe(forward.totalSpendingPaise);
        expect(shareSum).toBe(forward.totalSpendingPaise);

        // Applying suggestions zeroes every member's net and every suggestion passes OD-5a validateSettlement
        expect(forward.suggestions.length).toBeLessThanOrEqual(users.length - 1);
        for (const t of forward.suggestions) {
          expect(t.amountPaise).toBeGreaterThanOrEqual(1);
          const check = validateSettlement({
            fromUserId: t.fromUserId,
            toUserId: t.toUserId,
            fromMember: { groupId: 'g', userId: t.fromUserId, role: 'MEMBER', status: 'ACTIVE' },
            toMember: { groupId: 'g', userId: t.toUserId, role: 'MEMBER', status: 'ACTIVE' },
            payerNetPaise: forward.members.get(t.fromUserId)!.netPaise,
            payeeNetPaise: forward.members.get(t.toUserId)!.netPaise,
            amountPaise: t.amountPaise,
            settledOn: '2026-12-15',
            now: new Date('2026-12-15T12:00:00Z'),
          });
          expect(check).toEqual({ allowed: true });
          applied.set(t.fromUserId, (applied.get(t.fromUserId) ?? 0) + t.amountPaise);
          applied.set(t.toUserId, (applied.get(t.toUserId) ?? 0) - t.amountPaise);
        }
        for (const v of applied.values()) {
          expect(v).toBe(0);
        }
      }),
    );
  });

  it('matches the Goa Trip partial settlement fixture (§6.7) without altering spending', () => {
    const ledger = computeLedger(
      ['asha', 'bharat', 'chitra', 'dev'],
      [
        {
          payerUserId: 'asha',
          amountPaise: 100_000,
          splits: [
            { userId: 'asha', sharePaise: 33_334 },
            { userId: 'bharat', sharePaise: 33_333 },
            { userId: 'chitra', sharePaise: 33_333 },
          ],
        },
        {
          payerUserId: 'bharat',
          amountPaise: 300_000,
          splits: [
            { userId: 'asha', sharePaise: 75_000 },
            { userId: 'bharat', sharePaise: 75_000 },
            { userId: 'chitra', sharePaise: 75_000 },
            { userId: 'dev', sharePaise: 75_000 },
          ],
        },
        {
          payerUserId: 'chitra',
          amountPaise: 60_000,
          splits: [
            { userId: 'asha', sharePaise: 10_000 },
            { userId: 'dev', sharePaise: 50_000 },
          ],
        },
      ],
      [{ fromUserId: 'dev', toUserId: 'bharat', amountPaise: 50_000 }],
    );

    expect(ledger.totalSpendingPaise).toBe(460_000);
    expect(ledger.members.get('dev')?.netPaise).toBe(-75_000);
    expect(ledger.members.get('bharat')?.netPaise).toBe(141_667);
    expect(ledger.members.get('asha')?.netPaise).toBe(-18_334);
    expect(ledger.members.get('chitra')?.netPaise).toBe(-48_333);
    expect(ledger.suggestions).toEqual([
      { fromUserId: 'dev', toUserId: 'bharat', amountPaise: 75_000 },
      { fromUserId: 'chitra', toUserId: 'bharat', amountPaise: 48_333 },
      { fromUserId: 'asha', toUserId: 'bharat', amountPaise: 18_334 },
    ]);

    expect(ledger.pairs).toEqual([
      { debtorUserId: 'asha', creditorUserId: 'bharat', amountPaise: 41_667 },
      { debtorUserId: 'chitra', creditorUserId: 'asha', amountPaise: 23_333 },
      { debtorUserId: 'chitra', creditorUserId: 'bharat', amountPaise: 75_000 },
      { debtorUserId: 'dev', creditorUserId: 'bharat', amountPaise: 25_000 },
      { debtorUserId: 'dev', creditorUserId: 'chitra', amountPaise: 50_000 },
    ]);
  });
});
