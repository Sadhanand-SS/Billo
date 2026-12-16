import { describe, expect, it } from 'vitest';
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  normalizeEmail,
  validatePasswordLength,
} from './password-policy';

describe('Auth password and email policy', () => {
  it('requires at least 10 characters with no composition rules (FR-AUTH-9)', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(10);
    expect(validatePasswordLength('123456789').ok).toBe(false);
    expect(validatePasswordLength('abcdefghij')).toEqual({ ok: true });
    expect(validatePasswordLength('a'.repeat(MAX_PASSWORD_LENGTH)).ok).toBe(true);
    expect(validatePasswordLength('a'.repeat(MAX_PASSWORD_LENGTH + 1)).ok).toBe(false);
  });

  it('normalizes email addresses case-insensitively and trims whitespace', () => {
    expect(normalizeEmail('  Asha.Patel@Example.COM  ')).toBe('asha.patel@example.com');
  });
});
