# DR-004: Former Member Read Access (OD-9)

- **Date:** 2026-12-15
- **Status:** Accepted
- **Resolves:** OD-9

## Context

When a member leaves (`LEFT`) or is removed (`REMOVED`), their past expenses, splits, settlements, and audit events stay in the group's ledger.

## Decision

Choose **Option (a)**: Former members (`LEFT` or `REMOVED`) retain **read-only access** to the group's history.

- Former members cannot perform any mutation (create/edit expenses, create/void settlements, create/revoke invitations, edit group), receiving `NOT_A_MEMBER`.
- Non-members and pending invitees cannot view the group (`NOT_A_MEMBER`).
- Enforced behind `canViewGroup` (`src/domain/policies/group-policies.ts`).
