# DR-002: Password Reset Mechanism Before Email Delivery (OD-8)

- **Date:** 2026-12-14
- **Status:** Accepted
- **Resolves:** OD-8

## Context

Email delivery (e.g., Resend) is deferred until a verified sending domain is configured. Phase 2 requires a way for a user who forgets their password to regain access without weakening token security (`FR-AUTH-6`).

## Decision

Choose **Option (b): Owner-issued one-time reset link shared in chat** (`OD-8b`).

- No automated email is sent on forgot-password requests; instead, the UI directs the user to ask the owner for a reset link.
- An authenticated owner (configured via `BILLO_OWNER_EMAIL` or the initial owner account) can issue a single-use, expiring (1 hour), hashed password-reset link for a target user email and share it out-of-band (e.g., in chat).
- Consuming the reset link on `/reset-password` validates the token, updates the password (minimum 10 characters), and revokes all existing sessions for that user.

## Reason

Billo serves 5–20 friends who already communicate in a group chat, and there is no sending domain yet. Owner-issued one-time reset links avoid external email dependencies while still using cryptographically random, single-use, expiring, hashed tokens.
