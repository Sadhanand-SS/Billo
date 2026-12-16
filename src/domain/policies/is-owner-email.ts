import { normalizeEmail } from '../auth/password-policy';

/**
 * Checks whether an authenticated user is the configured Billo owner (OD-8b).
 * Returns false if BILLO_OWNER_EMAIL is unset or blank so reset-link issuance fails closed.
 */
export function isOwnerEmail(
  actorEmail: string,
  configuredOwnerEmail: string | undefined | null,
): boolean {
  if (!configuredOwnerEmail || configuredOwnerEmail.trim().length === 0) {
    return false;
  }
  return normalizeEmail(actorEmail) === normalizeEmail(configuredOwnerEmail);
}
