const IPV4_OCTET = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const IPV4_REGEX = new RegExp(`^${IPV4_OCTET}\\.${IPV4_OCTET}\\.${IPV4_OCTET}\\.${IPV4_OCTET}$`);

function isValidIpv4(ip: string): boolean {
  return IPV4_REGEX.test(ip);
}

function isValidIpv6(ip: string): boolean {
  if (!ip.includes(':') || ip.length > 45 || /[^0-9a-f:.]/i.test(ip)) {
    return false;
  }
  const doubleColonParts = ip.split('::');
  if (doubleColonParts.length > 2) {
    return false;
  }

  const expand = (segment: string) => (segment.length === 0 ? [] : segment.split(':'));
  const left = expand(doubleColonParts[0] ?? '');
  const right = doubleColonParts.length === 2 ? expand(doubleColonParts[1] ?? '') : [];
  const allGroups = [...left, ...right];

  if (allGroups.some((g) => g.length === 0 || g.length > 4 || !/^[0-9a-f]{1,4}$/i.test(g))) {
    return false;
  }

  if (doubleColonParts.length === 1) {
    return allGroups.length === 8;
  }
  return allGroups.length < 8;
}

/**
 * Validates and normalizes a single forwarded IP token (rejecting injection/control characters,
 * stripping optional ports/brackets, lowercasing IPv6, and unwrapping `::ffff:` IPv4-mapped forms).
 */
export function normalizeIpCandidate(raw: string): string | null {
  if (/[\u0000-\u001f\u007f]/.test(raw)) {
    return null;
  }
  let token = raw.trim();
  if (token.length === 0 || token.length > 64 || /\s/.test(token)) {
    return null;
  }

  // Strip bracketed IPv6 with optional :port, e.g. [2001:db8::1]:443
  const bracketed = token.match(/^\[([^\]]+)\](?::\d{1,5})?$/);
  if (bracketed?.[1]) {
    token = bracketed[1];
  } else {
    // Strip IPv4:port without touching raw IPv6 colons
    const ipv4WithPort = token.match(/^(\d{1,3}(?:\.\d{1,3}){3}):\d{1,5}$/);
    if (ipv4WithPort?.[1]) {
      token = ipv4WithPort[1];
    }
  }

  const lower = token.toLowerCase();
  if (lower.startsWith('::ffff:')) {
    const mappedV4 = lower.slice('::ffff:'.length);
    if (isValidIpv4(mappedV4)) {
      return mappedV4;
    }
  }

  if (isValidIpv4(lower) || isValidIpv6(lower)) {
    return lower;
  }
  return null;
}

function firstValidFromHeader(value: string | null): string | null {
  if (!value) {
    return null;
  }
  for (const part of value.split(',')) {
    const normalized = normalizeIpCandidate(part);
    if (normalized) {
      return normalized;
    }
  }
  return null;
}

/**
 * Extracts and normalizes the client IP from request headers.
 * Precedence: Vercel's trusted edge header (`x-vercel-forwarded-for`), `x-real-ip`,
 * then `x-forwarded-for`, falling back to `127.0.0.1` in local/test contexts.
 */
export function extractClientIp(hdrs: Headers): string {
  return (
    firstValidFromHeader(hdrs.get('x-vercel-forwarded-for')) ??
    firstValidFromHeader(hdrs.get('x-real-ip')) ??
    firstValidFromHeader(hdrs.get('x-forwarded-for')) ??
    '127.0.0.1'
  );
}
