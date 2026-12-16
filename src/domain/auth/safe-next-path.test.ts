import { describe, expect, it } from 'vitest';
import { extractInviteTokenFromNextPath, safeNextPath } from './safe-next-path';

describe('safeNextPath & invite token extraction (RC-15, DR-010)', () => {
  it('accepts safe relative paths and rejects open-redirect bypass vectors', () => {
    expect(safeNextPath('/invite/abc123def4567890?from=wa')).toBe('/invite/abc123def4567890?from=wa');
    expect(safeNextPath('/groups/123')).toBe('/groups/123');
    expect(safeNextPath('/dashboard')).toBe('/dashboard');

    // Malformed / open redirect vectors
    expect(safeNextPath('//evil.example')).toBe('/dashboard');
    expect(safeNextPath('/\\evil.example')).toBe('/dashboard');
    expect(safeNextPath('///evil.example')).toBe('/dashboard');
    expect(safeNextPath('/\t//evil.example')).toBe('/dashboard');
    expect(safeNextPath('/foo\\bar')).toBe('/dashboard');
    expect(safeNextPath('https://evil.example/invite/abc')).toBe('/dashboard');
    expect(safeNextPath('http://evil.example')).toBe('/dashboard');
    expect(safeNextPath('javascript:alert(1)')).toBe('/dashboard');
    expect(safeNextPath('groups')).toBe('/dashboard');
    expect(safeNextPath(undefined)).toBe('/dashboard');
    expect(safeNextPath(null)).toBe('/dashboard');
    expect(safeNextPath(['/invite/abc'])).toBe('/dashboard');
  });

  it('extracts invite tokens strictly from safe /invite/<token> paths', () => {
    const token = 'valid_invite_token_0123456789abcdef';
    expect(extractInviteTokenFromNextPath(`/invite/${token}`)).toBe(token);
    expect(extractInviteTokenFromNextPath(`/invite/${encodeURIComponent(token)}?x=1`)).toBe(token);
    expect(extractInviteTokenFromNextPath('/invite/too-short')).toBeNull();
    expect(extractInviteTokenFromNextPath('/\\evil.example/invite/' + token)).toBeNull();
    expect(extractInviteTokenFromNextPath('https://evil.example/invite/' + token)).toBeNull();
    expect(extractInviteTokenFromNextPath('/dashboard')).toBeNull();
  });
});
