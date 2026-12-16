# DR-010: Invite-Only Registration (OD-4)

- **Date:** 2026-12-16
- **Status:** Accepted
- **Resolves:** OD-4
- **Supersedes:** [DR-001](DR-001-registration-policy.md) (open sign-up)
- **Implementation:** Not complete. Sign-up is still open in the code; see [RECOMMENDED_CHANGES.md](../reviews/RECOMMENDED_CHANGES.md) RC-09 and RC-14

## Context

DR-001 chose open sign-up because invitations did not exist yet. They do now. Billo is private, for 5 to 20 friends, on the public internet. Email addresses are not verified, and the account whose email matches `BILLO_OWNER_EMAIL` may issue password reset links for anyone. With open sign-up, a stranger who registers that address first could take over every account.

## Decision

Choose **Option (a): invite-only sign-up** (`OD-4a`).

- A new account requires a valid invitation link: not expired, revoked or used up, and for a group that is not archived.
- The only exception is the very first account in an empty database, so the owner can start.
- Signing up does not use up the invitation. Accepting it does, as before.
- Existing accounts are not affected, and signing in never needs an invitation.
- Opening `/sign-up` without an invitation explains that Billo is invite-only.

## Reason

It removes the takeover risk, keeps strangers out of a private app, and costs little because invitations already work.

## Consequences

- DR-001 said that only `canRegister` would need to change. That is not enough: it is a pure function and cannot look up a token. The sign-up use case must check the invitation and pass the result to `canRegister`.
- The direct route `POST /api/auth/sign-up/email` must be closed, or it bypasses this rule.
- A link with one use could let more than one person create an account before one of them accepts it. Only one can join the group. This is accepted.
- **Order for going live:** deploy, register the owner's account, set `BILLO_OWNER_EMAIL`, then share the address.
