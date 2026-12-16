# DR-005: Member Removal and Owner Departure (OD-10)

- **Date:** 2026-12-15
- **Status:** Accepted
- **Resolves:** OD-10

## Context

A group always requires one active `OWNER` (enforced by a partial unique index on `group_member`). Owners may wish to leave a group or remove inactive/departing members.

## Decision

Confirm **OD-10**:

- The `OWNER` may remove another active `MEMBER`, subject to the same balance rule as leaving (`canLeaveGroup` / `canRemoveMember`, requiring zero outstanding balance per `OD-1`).
- The `OWNER` cannot leave or be removed while holding the `OWNER` role; they must first transfer ownership to another active `MEMBER` (atomically swapping roles in the same transaction and recording an audit event).
