# DR-001: Registration Policy (OD-4)

- **Date:** 2026-12-14
- **Status:** Superseded by [DR-010](DR-010-invite-only-registration.md) on 2026-12-16
- **Resolves:** OD-4

## Context

Billo is a private expense-sharing web app for 5–20 friends deployed on the public internet. Before Phase 2 (Authentication and accounts) can be finalised, the registration policy must be decided: whether sign-up requires a valid invitation link (OD-4a) or is open (OD-4b).

## Decision

Choose **Option (b): Open sign-up** (`OD-4b`) for initial development and Phase 2 launch.

Registration remains gated behind the domain policy function `canRegister` (`src/domain/policies/can-register.ts`), so switching to invite-only (`OD-4a`) once Phase 3 (Groups and invitations) is implemented requires changing only that single policy function.

## Reason

Invitations are implemented in Phase 3. Choosing open sign-up now lets the owner and testers sign up, sign in, and verify authentication end-to-end without blocking on Phase 3 or needing special bootstrap bypasses, while preserving the single-policy boundary (`canRegister`) for switching to invite-only later if desired.
