# DR-006: Expense Edit and Delete Permissions (OD-2)

- **Date:** 2026-12-15
- **Status:** Accepted
- **Resolves:** OD-2

## Context

Shared expenses among 5–20 friends occasionally contain typos or wrong split participants. Billo needs a clear rule on who can modify or soft-delete a live expense.

## Decision

Choose **Option (a)**: Any `ACTIVE` member of the group may edit or soft-delete an expense in a non-archived group.

- Every edit and deletion is audited with full before/after snapshots and net-balance deltas (`INV-9`), and protected by optimistic `version` checks (`INV-13`) and former-member immutability (`INV-11`).
- Enforced behind `canEditExpense` (`src/domain/policies/expense-policies.ts`).
