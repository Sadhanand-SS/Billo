# DR-003: Group Archiving Rules (OD-3)

- **Date:** 2026-12-15
- **Status:** Accepted
- **Resolves:** OD-3

## Context

Groups hold shared financial history. Deleting a group outright would destroy expenses, settlements, and audit records needed by friends.

## Decision

Choose **Option (a)**: Groups are never hard-deleted; they are **archived** instead.

- Only the active `OWNER` may archive or unarchive a group.
- Archiving is allowed only when every member's net balance in the group is `0` paise.
- Archived groups are read-only for all financial, membership, and invitation mutations (`GROUP_ARCHIVED`), and the owner may unarchive the group later.
- Enforced behind `canArchiveGroup` (`src/domain/policies/group-policies.ts`).
