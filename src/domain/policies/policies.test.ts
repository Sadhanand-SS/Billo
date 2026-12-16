import { describe, expect, it } from 'vitest';
import { canRegister } from './can-register';
import { isOwnerEmail } from './is-owner-email';

describe('Auth domain policies', () => {
  it('canRegister enforces DR-010 (OD-4a): requires valid invitation after first bootstrap user', () => {
    expect(canRegister({ hasValidInvitation: false, isFirstUser: true })).toEqual({
      allowed: true,
    });
    expect(canRegister({ hasValidInvitation: true, isFirstUser: false })).toEqual({
      allowed: true,
    });
    expect(canRegister({ hasValidInvitation: true, isFirstUser: true })).toEqual({
      allowed: true,
    });
    expect(canRegister({ hasValidInvitation: false, isFirstUser: false })).toMatchObject({
      allowed: false,
      code: 'FORBIDDEN',
    });
  });

  it('isOwnerEmail compares case-insensitively and fails closed when unset (OD-8b)', () => {
    expect(isOwnerEmail('Owner@Example.com', 'owner@example.com')).toBe(true);
    expect(isOwnerEmail('friend@example.com', 'owner@example.com')).toBe(false);
    expect(isOwnerEmail('owner@example.com', undefined)).toBe(false);
    expect(isOwnerEmail('owner@example.com', '   ')).toBe(false);
  });
});
