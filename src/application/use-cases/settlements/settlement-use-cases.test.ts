import { describe, expect, it, vi } from 'vitest';
import { ok } from '@/application/errors';
import type { AuthProviderPort, ClockPort, IdGeneratorPort, LoggerPort } from '@/application/ports/auth';
import type { SettlementRepositoryPort } from '@/application/ports/settlements';
import { createSettlementUseCases } from './settlement-use-cases';

const gid = '00000000-0000-4000-8000-000000000001';
const ikey = '00000000-0000-4000-8000-000000000099';
const sid = '00000000-0000-4000-8000-000000000055';

function makeDeps(authenticated = true) {
  const authProvider: AuthProviderPort = {
    getSession: vi.fn().mockResolvedValue(
      authenticated
        ? {
            session: { id: 's1', expiresAt: new Date() },
            user: { id: 'u1', name: 'Asha', email: 'asha@example.com', createdAt: new Date() },
          }
        : null,
    ),
    signUpWithEmail: vi.fn(),
    signInWithEmail: vi.fn(),
    signOutCurrent: vi.fn(),
    revokeAllSessions: vi.fn(),
  };

  const settlementRepo: SettlementRepositoryPort = {
    createSettlement: vi.fn().mockResolvedValue(ok({ id: sid, replayed: false })),
    voidSettlement: vi.fn().mockResolvedValue(ok({ id: sid })),
    listSettlements: vi.fn().mockResolvedValue(ok([])),
  };

  const clock: ClockPort = { now: () => new Date('2026-12-15T12:00:00.000Z') };
  const ids: IdGeneratorPort = { nextId: () => 'req-1' };
  const logger: LoggerPort = { info: vi.fn(), error: vi.fn() };

  return { authProvider, settlementRepo, clock, ids, logger };
}

describe('settlement use-cases', () => {
  it('validates inputs and forwards trimmed values to repository on create', async () => {
    const deps = makeDeps(true);
    const uc = createSettlementUseCases(deps);

    const sameParty = await uc.createSettlement({
      groupId: gid,
      fromUserId: 'u1',
      toUserId: 'u1',
      amountPaise: 5000,
      settledOn: '2026-12-15',
      idempotencyKey: ikey,
      headers: new Headers(),
    });
    expect(sameParty.ok).toBe(false);
    if (!sameParty.ok) expect(sameParty.code).toBe('SAME_PARTY');

    const future = await uc.createSettlement({
      groupId: gid,
      fromUserId: 'u1',
      toUserId: 'u2',
      amountPaise: 5000,
      settledOn: '2026-12-20',
      idempotencyKey: ikey,
      headers: new Headers(),
    });
    expect(future.ok).toBe(false);
    if (!future.ok) expect(future.code).toBe('VALIDATION_FAILED');

    const valid = await uc.createSettlement({
      groupId: gid,
      fromUserId: 'u1',
      toUserId: 'u2',
      amountPaise: 5000,
      settledOn: '2026-12-15',
      note: '   UPI paid   ',
      idempotencyKey: ikey,
      headers: new Headers(),
    });
    expect(valid).toEqual({ ok: true, data: { id: sid, replayed: false } });
    expect(deps.settlementRepo.createSettlement).toHaveBeenCalledWith(
      expect.objectContaining({
        note: 'UPI paid',
        actorUserId: 'u1',
        confirmDuplicate: false,
      }),
    );
  });

  it('requires a reason on void and blocks unauthenticated calls', async () => {
    const unauth = createSettlementUseCases(makeDeps(false));
    const denied = await unauth.voidSettlement({
      groupId: gid,
      settlementId: sid,
      voidReason: 'Wrong amount',
      headers: new Headers(),
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.code).toBe('UNAUTHENTICATED');

    const uc = createSettlementUseCases(makeDeps(true));
    const emptyReason = await uc.voidSettlement({
      groupId: gid,
      settlementId: sid,
      voidReason: '   ',
      headers: new Headers(),
    });
    expect(emptyReason.ok).toBe(false);
    if (!emptyReason.ok) expect(emptyReason.code).toBe('VALIDATION_FAILED');

    const valid = await uc.voidSettlement({
      groupId: gid,
      settlementId: sid,
      voidReason: ' Entered twice ',
      headers: new Headers(),
    });
    expect(valid).toEqual({ ok: true, data: { id: sid } });
  });
});
