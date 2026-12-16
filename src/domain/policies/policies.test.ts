import { describe, expect, it } from 'vitest';
import { canRegister } from './can-register';
import { isOwnerEmail } from './is-owner-email';

describe('Auth domain policies', () => {
  it('canRegister allows open sign-up per DR-001 (OD-4b)', () => {
    expect(canRegister({ email: 'friend@example.com' })).toEqual({ allowed: true });
  });

  it('isOwnerEmail compares case-insensitively and fails closed when unset (OD-8b)', () => {
    expect(isOwnerEmail('Owner@Example.com', 'owner@example.com')).toBe(true);
    expect(isOwnerEmail('friend@example.com', 'owner@example.com')).toBe(false);
    expect(isOwnerEmail('owner@example.com', undefined)).toBe(false);
    expect(isOwnerEmail('owner@example.com', '   ')).toBe(false);
  });
});
