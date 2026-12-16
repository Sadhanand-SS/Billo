const DUMMY_ORIGIN = 'http://billo.invalid';

/**
 * RC-15: Validates a post-auth redirect target strictly by parsing against a synthetic origin.
 * Rejects protocol-relative paths (`//evil.example`), backslashes (`/\evil.example`),
 * ASCII control characters, and external URLs, falling back to `/dashboard`.
 */
export function safeNextPath(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.startsWith('/')) {
    return '/dashboard';
  }
  if (raw.includes('\\') || /[\u0000-\u001f\u007f]/.test(raw)) {
    return '/dashboard';
  }
  try {
    const url = new URL(raw, DUMMY_ORIGIN);
    if (url.origin !== DUMMY_ORIGIN || !url.pathname.startsWith('/')) {
      return '/dashboard';
    }
    return url.pathname + url.search;
  } catch {
    return '/dashboard';
  }
}

/**
 * Extracts a raw group invitation token from a safe `/invite/<token>` redirect path.
 */
export function extractInviteTokenFromNextPath(nextPath: unknown): string | null {
  const safe = safeNextPath(nextPath);
  const match = safe.match(/^\/invite\/([^/?#]+)/);
  if (!match || !match[1]) {
    return null;
  }
  try {
    const decoded = decodeURIComponent(match[1]).trim();
    return decoded.length >= 16 ? decoded : null;
  } catch {
    return null;
  }
}
