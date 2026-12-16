import { describe, expect, it } from 'vitest';
import { extractClientIp, normalizeIpCandidate } from './client-ip';

describe('extractClientIp & normalizeIpCandidate', () => {
  it('prioritizes x-vercel-forwarded-for, then x-real-ip, then x-forwarded-for', () => {
    const hdrs = new Headers({
      'x-vercel-forwarded-for': '198.51.100.10',
      'x-real-ip': '203.0.113.20',
      'x-forwarded-for': '192.0.2.30',
    });
    expect(extractClientIp(hdrs)).toBe('198.51.100.10');

    const noVercel = new Headers({
      'x-real-ip': '203.0.113.20',
      'x-forwarded-for': '192.0.2.30',
    });
    expect(extractClientIp(noVercel)).toBe('203.0.113.20');

    const forwardedOnly = new Headers({
      'x-forwarded-for': '192.0.2.30, 10.0.0.1',
    });
    expect(extractClientIp(forwardedOnly)).toBe('192.0.2.30');
  });

  it('ignores spoofed/malformed header values and normalizes IPv6/IPv4-mapped addresses', () => {
    // Spoofed x-forwarded-for cannot override trusted x-vercel-forwarded-for
    expect(
      extractClientIp(
        new Headers({
          'x-forwarded-for': '8.8.8.8',
          'x-vercel-forwarded-for': '198.51.100.44',
        }),
      ),
    ).toBe('198.51.100.44');

    // Malformed garbage before valid IP or across headers falls back safely
    expect(
      extractClientIp(
        new Headers({
          'x-vercel-forwarded-for': 'not-an-ip, 999.999.999.999',
          'x-real-ip': '198.51.100.55:443',
        }),
      ),
    ).toBe('198.51.100.55');

    expect(
      extractClientIp(
        new Headers({
          'x-forwarded-for': 'bad-host, 999.0.0.1',
        }),
      ),
    ).toBe('127.0.0.1');

    // Control characters rejected directly by normalizer
    expect(normalizeIpCandidate("127.0.0.1\r\n")).toBeNull();
    expect(normalizeIpCandidate("127.0.0.1\x00")).toBeNull();

    // IPv4-mapped IPv6 and uppercase IPv6 normalize consistently
    expect(normalizeIpCandidate('::FFFF:198.51.100.77')).toBe('198.51.100.77');
    expect(normalizeIpCandidate('[2001:DB8::1]:8443')).toBe('2001:db8::1');
    expect(normalizeIpCandidate('256.1.1.1')).toBeNull();
    expect(normalizeIpCandidate('evil.example')).toBeNull();
  });
});
