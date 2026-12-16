# DR-009: Archive All, Restore and Clear All

- **Date:** 2026-12-16
- **Status:** Accepted
- **Resolves:** Behaviour of the bulk expense features, which the master design did not cover (recorded as C-26)
- **Implementation:** Not complete. The code must change to match; see [RECOMMENDED_CHANGES.md](../reviews/RECOMMENDED_CHANGES.md) RC-01 to RC-04, RC-07 and RC-18 to RC-20

## Context

After the first design, the owner added three group-level features: Archive all, Restore all and Clear all. A review found that archived expenses still counted in balances, that settlements were not handled on archive, and that Clear all could bring back a debt already paid. The rules below settle how the features must behave.

## Decision

**Archive all** (any active member)
- Moves every live expense **and every live settlement** in the group into the archive, together.
- Archived records have no effect on balances, suggestions, settlement caps, dashboard or analytics.
- Allowed while balances are open. The dialog names the open amount being set aside.
- Reversible.

**Restore**
- *Restore all* (any active member) returns every archived expense and settlement. The balances that were archived come back exactly.
- *Restore one* (any active member) returns a single expense. Its settlements stay archived, so its full debt counts again. The app shows the balance change and asks for confirmation first.

**Clear all** (**group owner only**)
- Expenses cannot be cleared until every member's balance is ₹0.00.
- Soft-deletes all live expenses and voids all live settlements. Every balance is exactly ₹0.00 afterwards.
- If no expenses remain, active or archived, the owner may reset leftover settlements even though balances are not zero.
- Archived records are not touched.
- Not reversible in the app. Audit records are kept.

**All of them**
- Run through `runFinancialMutation` and write audit events in the same transaction.
- Are refused with `FORMER_MEMBER_AFFECTED` if they would change the net balance of someone who has left.
- Are refused in an archived group.

## Reason

- **Settlements move with expenses.** If the expense leaves the ledger and its repayment stays, the debt reverses. Example: Asha paid ₹1,000, Bharat repaid his ₹500. Archiving only the expense would show Asha owing Bharat ₹500.
- **Settle before clearing.** Clearing removes records for good. Doing it with open balances would erase real debts between friends.
- **Owner only for clearing.** It is the only one of these actions that cannot be undone. Archive and restore are reversible, so every active member may use them.

## Alternatives rejected

- *Archive expenses only:* creates false debts, as shown above.
- *Archive only when settled:* narrows the feature without need, because archiving is reversible.
- *Any active member may clear:* one person could remove everyone's history.

## Consequences

- `settlement` gains `archived_at` and `archived_by`, and the `settlement_guard` trigger must allow them to change.
- The audit actions `EXPENSES_ARCHIVED` and `EXPENSES_RESTORED` are added.
- A new policy function, `canClearGroup`, holds the owner-only rule.
- While an open debt is archived, the members involved count as settled and may leave the group. Restoring that debt is then refused until they rejoin.
- **Before the first release with this change:** restore all archived expenses in every group, deploy, then archive again. Otherwise balances change the moment the release goes live.
