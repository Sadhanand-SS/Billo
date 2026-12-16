# Billo — Design to Codebase Review

| | |
|---|---|
| **Date** | 16 December 2026 |
| **Reviewed against** | [BILLO_MASTER_DESIGN.md](../design/BILLO_MASTER_DESIGN.md) v0.4 and DR-001 to DR-008. The design has since moved to v0.5, which adds the owner decisions below |
| **Code state** | Working folder as of 16 Dec 2026, 10:24 IST. Line numbers refer to that state |
| **Type** | Review only. No application file was changed by this review |
| **Companions** | [RECOMMENDED_CHANGES.md](RECOMMENDED_CHANGES.md) · [DESIGN_DISCREPANCIES.md](DESIGN_DISCREPANCIES.md) · [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md) |

> **The code changed while it was being reviewed.** Between 10:11 and 10:18 another tool edited `next.config.ts`, `prisma-expense-repo.ts`, `ExpensesTabPanel.tsx`, `GroupDetailView.tsx`, `BalancesTabPanel.tsx` and `expense-use-cases.test.ts`. The edits added a "settle before clearing" guard to Clear all and fixed the empty state on the Balances tab. All affected findings were re-checked against the new code. With no git history (F-12), what changed before this review cannot be reconstructed.

## Contents

1. [Executive summary](#1-executive-summary)
2. [Design compliance](#2-design-compliance)
3. [Architecture](#3-architecture)
4. [Functional completeness](#4-functional-completeness)
5. [Critical and high-risk findings](#5-critical-and-high-risk-findings)
6. [Medium and low-priority findings](#6-medium-and-low-priority-findings)
7. [Financial correctness](#7-financial-correctness)
8. [Security](#8-security)
9. [Test coverage](#9-test-coverage)
10. [Performance and maintainability](#10-performance-and-maintainability)
11. [Deployment readiness](#11-deployment-readiness)
12. [Strengths worth preserving](#12-strengths-worth-preserving)
13. [How this review was done, and its limits](#13-how-this-review-was-done-and-its-limits)

---

## 1. Executive summary

**Billo follows its design closely, and its money core is sound. It is not ready for friends to use yet.**

The problems sit in the newest features (Archive, Restore, Clear), around the edges of the core, and in operations. The central model is right, so nothing here calls for a rewrite.

**What is right**
- Splits, rounding, net balances and settlement suggestions are correct and well tested.
- Expense edits, settlements and Clear all run in one locked transaction with a before/after ledger check.
- The database enforces immutability of settlements and audit records by itself.

**What is wrong, in order of importance**

1. **Archived expenses still count in every balance** (F-01), the opposite of the stated product decision. Fixing only that would create false debts in settled groups, because their settlements stay live (F-03). Both must ship together.
2. **Clear all can bring back a debt that was already paid** (F-02). The guard added during this review does not cover a group with both archived and active expenses. A worked case ends with one friend owing ₹500.00 twice.
3. **The Clear all dialog can mislead someone into deleting everything** (F-04). With a filter that matches nothing, the screen offers to "Reset settlements" and then removes every active expense.
4. **Open forms are wiped by other people's activity** (F-05), which also discards the key that prevents duplicate settlements.
5. **No git repository, and development runs on the production database branch** (F-12, F-08). These two make every other mistake harder to undo.
6. **The tests cannot see these bugs** (F-11). All 68 pass. The rules above live in database code that no test runs.

| Severity | Count | Findings |
|---|---:|---|
| Critical | 2 | F-01, F-02 |
| High | 11 | F-03, F-04, F-05, F-06, F-07, F-08, F-09, F-10, F-11, F-12, F-13 |
| Medium | 28 | F-14, F-15, F-16, F-17, F-18, F-19, F-20, F-21, F-22, F-23, F-24, F-25, F-26, F-27, F-28, F-29, F-30, F-31, F-32, F-33, F-34, F-35, F-36, F-37, F-38, F-39, F-40, F-41 |
| Low | 8 | F-42, F-43, F-44, F-45, F-46, F-47, F-48, F-49 |
| Optional | 2 | F-50, F-51 |

**Verdict:** complete roadmap batches 1 to 7 before inviting friends. Batches 1 and 3 carry most of the risk reduction.

**Owner decisions, 16 December 2026.** Four are settled, and recorded in [DR-009](../decisions/DR-009-bulk-expense-actions.md), [DR-010](../decisions/DR-010-invite-only-registration.md) and the master design v0.5:

- Archiving expenses also archives their settlements (D1).
- Expenses cannot be cleared until the group is settled (D4).
- Only the group owner can use Clear all (D3).
- Sign-up becomes invite-only (D2).

**The code does not do all of this yet.** No batch is blocked. Two smaller points are still open. See [DESIGN_DISCREPANCIES.md §5](DESIGN_DISCREPANCIES.md#5-owner-decisions).

---

## 2. Design compliance

| # | Area | Rating | Summary |
|---:|---|---|---|
| 1 | Product requirements | Good | Nearly all requirements are present. FR-BAL-3 is missing; FR-EXP-7 and FR-ANA-7 are partial |
| 2 | Architecture and code organisation | Good | Layers exist and lint enforces them. Business checks sit in repositories rather than use cases (accepted, §3) |
| 3 | Domain model and entities | Good | Matches §12. Archive fields were added without design text |
| 4 | Database schema and integrity | Very good | Composite foreign keys, CHECKs and triggers match §12.13. Two small pairing checks missing (F-49) |
| 5 | Authentication, authorization, security | Fair | Strong basics. Owner bootstrap, raw auth route and redirect need fixing (F-09, F-14, F-15) |
| 6 | Calculations and rounding | Very good | Integer paise, deterministic remainders, property tests |
| 7 | Splitting and ledger | Very good | Pure, small, and tested with the Goa Trip example |
| 8 | Settlements and balances | Good | Cap, idempotency and lock are correct. Voids ignore former members (F-06) |
| 9 | Edit, archive, restore, clear | **Poor** | Edit and delete are correct. The bulk features are not (F-01 to F-04, F-07, F-19, F-20) |
| 10 | Invitations, groups, membership | Good | Hashed tokens and atomic claims. Rejoin gap (F-21) |
| 11 | Analytics and reporting | Fair | Spending figures are right. "Remaining to settle" is not (F-10) |
| 12 | Theme engine | Good | Engine is sound. Some MUI controls ignore the palette (F-33) |
| 13 | UI and accessibility | Fair | Careful design work. Form resets and missing labels (F-05, F-29) |
| 14 | Error handling | **Poor** | Failures are silent on both client and server (F-13, F-16, F-22) |
| 15 | Concurrency and consistency | Good | Lock plus version works by reading. Untested, and archive/restore skip the pipeline (F-07) |
| 16 | Testing and quality | Fair | Domain good; database behaviour untested (F-11, F-41) |
| 17 | Performance and maintainability | Good | Nothing is slow at this scale. A few very large UI files |
| 18 | Deployment readiness | **Poor** | No git, backups, migration job or runbook (F-08, F-12, F-39) |

---

## 3. Architecture

**The modular monolith is real.** `src/domain` is free of framework imports, `src/application` defines use cases and ports, `src/infrastructure` holds Prisma code, and `src/composition` wires them. ESLint boundary rules enforce this, and have their own tests.

**One deviation, recommended to keep.** §11.2 places authorization and business checks in application use cases. In practice, use cases validate input and session, and the Prisma repositories call the pure policy functions inside the locked transaction. That is the safer place, because the check and the write see the same data. Moving it would be a large rewrite with no user benefit. Update the design instead (DD-10), and cover it with database tests (F-11).

**Where the pattern broke.** `runFinancialMutation` (§11.4) is the best structural idea in the codebase. Archive all, Restore and Restore all bypass it with three copies of its first half (F-07). Most of the bulk-feature defects follow from that.

**Ports and adapters** are at the edge of too much for this size, but they exist, they are consistent, and they make the unit tests fast. Leave them. Do not add more.

---

## 4. Functional completeness

| Requirement group | State | Exceptions |
|---|---|---|
| FR-AUTH-1…10 | Implemented | FR-AUTH-7 can be bypassed through the raw route (F-14) |
| FR-GRP-1…9 | Implemented | No confirmation on Remove, Leave, Transfer, Archive (F-26) |
| FR-INV-1…8 | Implemented | FR-INV-9 (email) deferred, as designed |
| FR-EXP-1…10 | Implemented | FR-EXP-7 history omits date, method and shares (F-25) |
| FR-BAL-1, 2, 4 | Implemented | Pair wording is misleading (F-30) |
| **FR-BAL-3** | **Missing** | Group total owed and total owing are not shown (F-31) |
| FR-SET-1…7 | Implemented | FR-SET-4: key can change mid-form (F-05); changed payload reported as success (F-32) |
| FR-ANA-1…6, 8 | Implemented | Category chart cuts at five (F-28) |
| FR-ANA-7 | Partial | Outstanding figure wrong when filtered (F-10) |
| T-1…T-14 | 10 met or built, 3 partly, 1 not | T-14 not met on a new device (F-35); T-7 partly (F-35); T-8 partly (F-33); T-9 crashes above five seeds (F-43) |
| Archive all, Restore all, Clear all | Present, not correct | See §7 |

Built beyond the design: live sync, offline banner, combination filters, daily view, settlement chart, single-expense restore, reset of leftover settlements. Details in [DESIGN_DISCREPANCIES.md §1](DESIGN_DISCREPANCIES.md#1-implemented-but-missing-from-the-master-design).

---

## 5. Critical and high-risk findings

Each record has all fields. The code example is kept once, in RECOMMENDED_CHANGES.md, so the two documents cannot disagree. Severity: **Critical** = wrong money shown or stored in normal use. **High** = likely data loss, takeover or wrong figures. **Medium** = should be fixed before or soon after launch. **Low** and **Optional** can wait.

### F-01 · Archived expenses still count in every balance and analytics figure

**Critical** · Financial correctness · Mandatory

- **Design reference:** Owner decision (Archive all: "archived expenses should not affect member balances"); §5.4 AC, §6.4, §6.9, §8 scope (design v0.5), DR-009
- **Files and functions:** `src/infrastructure/db/financial-mutation.ts:49` (`loadLiveGroupNetsInTx`); `src/infrastructure/ledger/prisma-ledger-repo.ts:44` (`getGroupLedger`), `:181` (`getDashboardPosition`); `src/infrastructure/analytics/prisma-analytics-repo.ts:77` (`getAnalyticsReport`); copy at `src/features/expenses/ui/ExpensesTabPanel.tsx:1069`, `:1104`
- **Current behaviour:** All four loaders filter on `deletedAt: null` only. The expense list (`prisma-expense-repo.ts:550`) does exclude archived rows. After Archive all, the Expenses tab shows ₹0.00 while Balances, Dashboard and Analytics show the full amount. The dialog tells users "Balances and settlements stay unchanged".
- **Expected behaviour:** An archived expense is out of balances, suggestions, settlement caps, leave/remove/archive-group checks, dashboard and analytics until it is restored.
- **Gap:** `archivedAt` is never tested outside the expense list.
- **Why it matters:** The feature does the opposite of what the owner decided. Two screens show different totals for the same group, and friends can be asked to settle expenses they believe are out of play.
- **Recommended change:** Define "live" once and use it in all four loaders. Correct the dialog and toast text. Ship together with F-03, never alone.
- **Implementation pattern:** One exported `where` fragment per table. No new abstraction, no service class.
- **Algorithm or logic:** live expense = not deleted AND not archived. Everything derived from `computeNetBalances` then follows with no change to the domain code.
- **Code example:** [RC-01](RECOMMENDED_CHANGES.md#rc-01--archived-expenses-still-count-in-every-balance-and-analytics-figure)
- **Tests required:** Integration: (1) expense of ₹1,000 split two ways, archive, expect no nets, suggestions, dashboard or analytics amounts; (2) restore, expect the exact earlier nets; (3) the Expenses, Balances, Dashboard and Analytics totals agree in each state.
- **Dependencies and risks:** F-03 must ship in the same release. **Data risk on release:** groups that already hold archived expenses will change balance the moment this deploys. Before deploying, list them (`SELECT DISTINCT group_id FROM expense WHERE archived_at IS NOT NULL AND deleted_at IS NULL`), press Restore all in each, deploy, then archive again.

### F-02 · Clear all can bring a paid debt back when the group also has archived expenses

**Critical** · Financial correctness · Mandatory

- **Design reference:** Owner decisions (Clear all resets the group's active financial state; D4: not allowed until the group is settled); INV-4, §6.4
- **Files and functions:** `src/infrastructure/expenses/prisma-expense-repo.ts:787-985` (`clearAllExpenses`), guards at `:830-861`
- **Current behaviour:** Clear all deletes only non-archived expenses (`:811`) but voids every live settlement (`:912`). Archived expenses stay in the ledger (F-01). Guards added on 16 Dec refuse when balances are unsettled, or when only archived expenses remain. They do not cover a group with both archived and active expenses.
- **Expected behaviour:** After Clear all, every member's net is exactly ₹0.00, or the action is refused with nothing written.
- **Gap:** Reproduced with Billo's own `computeNetBalances`. E1 ₹1,000 archived, E2 ₹600 active, both split Asha/Bharat and paid by Asha, and Bharat has settled ₹800. The guard sees nets of 0 and allows it. E2 is deleted, the ₹800 settlement is voided, E1 is still counted. Result: **Bharat owes Asha ₹500.00 for a debt already paid.**
- **Why it matters:** A friend is asked to pay twice. Voids are one-time by design, so recovery means re-entering each settlement by hand.
- **Recommended change:** Step 1, today: refuse whenever any archived expense exists. Step 2, with F-01 and F-03: allow it again when active expenses exist, because archived items no longer touch the ledger. Keep refusing when *only* archived expenses remain. Keep a hard post-condition.
- **Implementation pattern:** Guard before any write. Post-condition by `throw`, because a returned `fail()` inside `prisma.$transaction` commits whatever was already written.
- **Algorithm or logic:** nets after clearing must be the empty or all-zero map. If not, roll back.
- **Code example:** [RC-02](RECOMMENDED_CHANGES.md#rc-02--clear-all-can-bring-a-paid-debt-back-when-the-group-also-has-archived-expenses)
- **Tests required:** Integration: the E1/E2 case above, expecting refusal (step 1) then nets of 0 with E1 still restorable (step 2). Property test over random expenses, settlements and archive states: after a successful clear every net is 0, and after a refused clear nothing changed.
- **Dependencies and risks:** Step 1 has none. Step 2 depends on F-01 and F-03.

### F-03 · Archiving expenses without their settlements would reverse the debt

**High** · Financial correctness / product rule · Mandatory

- **Design reference:** Owner decision D1 (16 Dec 2026): settlements are archived together with the expenses. §6.4, §6.9, DR-009
- **Files and functions:** `src/infrastructure/expenses/prisma-expense-repo.ts:626` (`archiveAllExpenses`), `:679`, `:735`; `prisma/schema.prisma:364` (`Settlement`); `settlement_guard()` in `prisma/migrations/20261216000000_settlements/migration.sql:50`
- **Current behaviour:** Archive all touches expenses only. Today this is hidden, because archived expenses still count.
- **Expected behaviour:** Archiving a settled group leaves it settled. Restoring brings back exactly the position that was archived.
- **Gap:** Once F-01 is fixed, a settled pair (E ₹1,000, settlement ₹500) becomes **Asha owes Bharat ₹500.00** after Archive all, because the repayment is still live and the expense is not. Computed with `computeNetBalances`.
- **Why it matters:** The most natural use of Archive all is "the trip is settled, start fresh". That exact case would create a false debt in the opposite direction.
- **Recommended change:** **Decided (D1).** Archive all moves live settlements into the archive together with the expenses, and Restore all brings both back. Archiving is allowed while balances are open, so the dialog must name the open amount and say it is set aside until restored. Offer Restore all while any archived expense *or* settlement exists, since single restores can otherwise strand the settlements. **Restoring one expense** leaves its settlements archived, so a debt that was paid counts as unpaid again (§6.9, A-17). Show the balance change and ask for confirmation before doing it.
- **Implementation pattern:** Two nullable columns on `settlement` and a small change to the existing trigger. No new table and no batch entity.
- **Algorithm or logic:** archive(group): set `archived_at/by` on all live expenses and all live settlements in one transaction. restoreAll(group): clear them on all archived, non-deleted, non-voided rows. Voiding an archived settlement is refused ("Restore it first").
- **Code example:** [RC-03](RECOMMENDED_CHANGES.md#rc-03--archiving-expenses-without-their-settlements-would-reverse-the-debt)
- **Tests required:** Integration: settled group, archive, nets all 0; Restore all, nets identical to before; unsettled group, archive then restore returns the original nets; raw SQL change of an archived settlement's amount is rejected; void of an archived settlement is rejected; restoring one expense from a settled archive changes the nets by exactly that expense, and the screen shows that change first.
- **Dependencies and risks:** No open decision. Rejected: leaving settlements live, because it creates debts nobody incurred; allowing archive only at ₹0.00, because it narrows the feature. Side effect to accept: while open debts are archived, a member counts as settled and may leave. Restore is then refused with `FORMER_MEMBER_AFFECTED` (F-07) until they rejoin.

### F-04 · The bulk dialog describes filtered data but acts on the whole group

**High** · UI / data loss · Mandatory

- **Design reference:** §9.5, §7.3 (effects shown before saving); owner decision on Clear all
- **Files and functions:** `src/features/expenses/ui/ExpensesTabPanel.tsx:140-142`, `:358-390`, `:500-521`, `:1050-1080`; `src/features/expenses/actions.ts:357` (`clearAllExpensesAction`)
- **Current behaviour:** Counts, totals and the new `canResetOrphanedSettlements` flag come from `data`, which holds the *filtered* list. The action sends only `groupId`.
- **Expected behaviour:** The dialog states what will actually be cleared, and the server refuses if that has changed.
- **Gap:** Apply a filter that matches nothing in a settled group with settlements. The screen now shows a banner, "Expenses are cleared… Reset settlements". Confirming it deletes **every active expense**, because the server sees active expenses and nets of 0. A filter showing 3 of 40 says "remove all 3" and removes 40.
- **Why it matters:** Cleared expenses cannot be restored in the app (A-13). One misleading click wipes a group's history.
- **Recommended change:** Build all bulk-action state from unfiltered `initialData`. Send the counts the user saw, and have the server compare them. Require the group name to be typed for Clear all. Say plainly that it cannot be undone.
- **Implementation pattern:** Compare-and-refuse, like the existing `version` check. No token or server-side draft needed.
- **Algorithm or logic:** expected = {activeExpenses, liveSettlements} captured when the dialog opens. Inside the lock, if either differs, return `STALE_VERSION`.
- **Code example:** [RC-04](RECOMMENDED_CHANGES.md#rc-04--the-bulk-dialog-describes-filtered-data-but-acts-on-the-whole-group)
- **Tests required:** Component or E2E test: zero-match filter shows no reset banner; partial filter shows full-group counts. Integration: wrong expected count is refused and writes nothing.
- **Dependencies and risks:** None. `liveSettlementCount` replaces the `hasGroupSettlements` boolean passed from `GroupDetailView.tsx:435`.

### F-05 · A friend's change wipes the form you are filling in, and replaces the idempotency key

**High** · Concurrency / UI · Mandatory

- **Design reference:** FR-SET-4, §6.7 ("each settlement form instance generates a UUID idempotency key"), §9.5
- **Files and functions:** `src/features/expenses/ui/AddExpenseDialog.tsx:146-186`; `src/features/settlements/ui/SettleUpDialog.tsx:84-123`; array created per render at `src/features/groups/ui/GroupDetailView.tsx:429`; poll at `GroupDetailView.tsx:115-152`
- **Current behaviour:** Both dialogs initialise in an effect that depends on `activeMembers` / `members`. The 4-second poll calls `router.refresh()` after any audit event, which creates new arrays, re-runs the effect, resets every field and, in Settle up, generates a new key.
- **Expected behaviour:** One form opening keeps its values and its key until it closes.
- **Gap:** Effect dependencies mix "dialog opened" with "props changed". Found by reading; not reproduced in a browser.
- **Why it matters:** Typed amounts disappear while two friends use the app together. Worse, if a settlement was saved but the reply was lost, the poll changes the key before the retry. The hard duplicate protection is then gone, leaving only the 10-minute soft check.
- **Recommended change:** Initialise once per opening.
- **Implementation pattern:** A `wasOpen` ref is the smallest change. Conditional mounting (`{open && <Dialog/>}`) is equally good.
- **Algorithm or logic:** run the initialiser only on the closed-to-open transition. Keep `expectedVersion` as it was at opening, so INV-13 still catches concurrent edits.
- **Code example:** [RC-05](RECOMMENDED_CHANGES.md#rc-05--a-friends-change-wipes-the-form-you-are-filling-in-and-replaces-the-idempotency-key)
- **Tests required:** Component test: open, type, re-render with new member arrays, expect the same values and the same key sent on submit. This needs `jsdom` and Testing Library as dev dependencies; if the owner prefers none, cover it in Playwright with two contexts.
- **Dependencies and risks:** None.

### F-06 · Voiding a settlement can give a departed member a new debt

**High** · Settlements / membership · Mandatory

- **Design reference:** C-2, INV-11, FR-GRP-7, §7.4 X5 (a former member's figures cannot change). §6.7 is silent on voids (DD-12)
- **Files and functions:** `src/infrastructure/settlements/prisma-settlement-repo.ts:149-215` (`voidSettlement`); `src/domain/settlement/settlement-rules.ts:49` (`canVoidSettlement`)
- **Current behaviour:** The policy checks that the actor is active and a party to the settlement. It never checks the other party's status.
- **Expected behaviour:** No action changes the net balance of someone who has left.
- **Gap:** Bharat pays Asha ₹500, reaches net 0 and leaves. Asha then voids the settlement. Bharat now owes ₹500 but is read-only and cannot act. Expense edits already block this case; voids do not.
- **Why it matters:** It breaks the promise behind "you can only leave at zero", and the remaining group can never reach ₹0.00, which also blocks archiving and clearing.
- **Recommended change:** Refuse the void when either party is not ACTIVE, using the existing `FORMER_MEMBER_AFFECTED` code and wording.
- **Implementation pattern:** Pass both statuses to the existing pure policy function.
- **Algorithm or logic:** A void always changes both parties' nets by the full amount, so a status check is exact. No ledger comparison needed.
- **Code example:** [RC-06](RECOMMENDED_CHANGES.md#rc-06--voiding-a-settlement-can-give-a-departed-member-a-new-debt)
- **Tests required:** Policy test for a LEFT and a REMOVED counterparty. Integration test: settle, leave, void, expect refusal, unchanged nets and no audit row.
- **Dependencies and risks:** Hide the Void button for these settlements in `BalancesTabPanel.tsx`.

### F-07 · Archive and restore skip the financial pipeline and leave no audit trail

**High** · Auditability / architecture · Mandatory

- **Design reference:** §11.4 ("Every financial mutation uses one helper"), INV-9, §7.5, §13.7
- **Files and functions:** `src/infrastructure/expenses/prisma-expense-repo.ts:626-785` (`archiveAllExpenses`, `unarchiveExpense`, `unarchiveAllExpenses`); `src/infrastructure/db/financial-mutation.ts:16-27`; `prisma/schema.prisma:157` (`AuditAction`); `src/features/activity/ui/ActivityFeedView.tsx:41-133`
- **Current behaviour:** Three copies of the lock and membership code. No `audit_event`. Restoring also erases `archived_by`. Only Archive all writes a log line (`expense-use-cases.ts:325`).
- **Expected behaviour:** One locked transaction, a before/after ledger check, and exactly one audit event with the net effect.
- **Gap:** The audit enum has no archive or restore action, and `runFinancialMutation` is not used.
- **Why it matters:** After F-01 these actions move real balances. Nobody could see who did it. Friends' open screens would also not update, because live sync watches the latest audit id.
- **Recommended change:** Route all three through `runFinancialMutation`. Add `EXPENSES_ARCHIVED` and `EXPENSES_RESTORED`. Write one group-level event per action listing the ids.
- **Implementation pattern:** Reuse the existing helper. Extend `FinancialAuditPayload.action` and allow `entityType: 'GROUP'`.
- **Algorithm or logic:** movedNets = `computeNetBalances(rowsMoved, settlementsMoved)`. If any non-active member has a non-zero entry, refuse with `FORMER_MEMBER_AFFECTED` before writing. Use moved nets, not per-expense figures, so fully settled history can still be archived.
- **Code example:** [RC-07](RECOMMENDED_CHANGES.md#rc-07--archive-and-restore-skip-the-financial-pipeline-and-leave-no-audit-trail)
- **Tests required:** Integration: each action writes exactly one event whose `netDelta` equals the real change; a refused action writes none; two parallel Archive all calls produce one event and one refusal; a former member and a non-member are refused.
- **Dependencies and risks:** Migration `ALTER TYPE "audit_action" ADD VALUE …` in its own migration file, because PostgreSQL cannot use a new enum value in the transaction that adds it. Pairs with F-01 and F-03. Add labels in the activity feed, and include these events in expense history.

### F-08 · Local development and opt-in tests point at the production database branch with the owner role

**High** · Data safety / operations · Mandatory

- **Design reference:** §15.1 (local uses its own database), §12.13 (least-privilege application role), §15.4
- **Files and functions:** `.neon` (`"branch": "production"`); `.env` and `.env.local` (values not shown); `tests/integration/auth-neon.test.ts` (`afterAll`); `tests/e2e/auth-flow.spec.ts`, `tests/e2e/responsive-axe.spec.ts`
- **Current behaviour:** `.env` and `.env.local` resolve to the same Neon endpoint on the branch named `production`, using one owner-type role for both the app and migrations. The integration test deletes every row of the rate-limit table. The E2E tests create accounts and never remove them.
- **Expected behaviour:** Daily development and tests cannot reach the friends' data. The running app cannot drop tables or disable triggers.
- **Gap:** No development branch, no separate role, and no guard in the tests.
- **Why it matters:** `prisma migrate dev` offers to reset the database when it detects drift. One accepted prompt on this setup erases real expenses.
- **Recommended change:** (1) Create a Neon `dev` branch and point `.env` and `.env.local` at it. (2) Make database tests read `TEST_DATABASE_URL` only and refuse to start without it. (3) Delete only the rows a test created. (4) Before real use, create an application role without DDL rights, as §12.13 describes.
- **Implementation pattern:** Configuration and a three-line guard.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-08](RECOMMENDED_CHANGES.md#rc-08--local-development-and-opt-in-tests-point-at-the-production-database-branch-with-the-owner-role)
- **Tests required:** Running the integration suite with only `DATABASE_URL` set must fail at once.
- **Dependencies and risks:** The owner changes the environment files. The review did not touch them. If no friend has used this database yet, this is a five-minute fix now and a risky one later.

### F-09 · Whoever registers the owner's email first gains account-takeover power

**High** · Security · Mandatory

- **Design reference:** C-18 / DR-010 (invite-only, replacing DR-001), C-19 / DR-002 (owner-issued reset links), §13.1
- **Files and functions:** `src/domain/policies/is-owner-email.ts:7`; `src/application/use-cases/auth/issue-password-reset-link.ts:60`; `src/domain/policies/can-register.ts:15`; `src/composition/auth.ts:96`
- **Current behaviour:** Anyone can sign up with any address, and addresses are not verified. A signed-in user whose email equals `BILLO_OWNER_EMAIL` may issue a reset link for any account. The variable is currently unset, so the feature fails closed.
- **Expected behaviour:** Only the real owner can ever hold that power, and strangers cannot register in a private app.
- **Gap:** The owner check trusts an unverified email. DR-001 planned to revisit invite-only sign-up once invitations existed. They do now, but the note that only `canRegister` must change is wrong: it is a pure function that cannot look up a token, and no caller passes one.
- **Why it matters:** If the variable is set before the owner registers, an outsider who guesses the address can reset every friend's password.
- **Recommended change:** **Decided (D2): sign-up becomes invite-only.** Also required: the owner registers **first**, then sets `BILLO_OWNER_EMAIL`, then the URL is shared.
- **Implementation pattern:** The sign-up use case looks up the token and passes a boolean to the pure policy.
- **Algorithm or logic:** allow if a valid, unexpired invitation token is presented, or if no user exists yet (first-run bootstrap).
- **Code example:** [RC-09](RECOMMENDED_CHANGES.md#rc-09--whoever-registers-the-owners-email-first-gains-account-takeover-power)
- **Tests required:** Policy table test. Use-case tests for a valid, expired, revoked and missing token. E2E for sign-up from an invitation.
- **Dependencies and risks:** F-14 must land first, or the raw auth route bypasses the rule. DR-010 records this and supersedes DR-001.

### F-10 · "Remaining to settle" is wrong whenever a filter is on

**High** · Analytics correctness · Mandatory

- **Design reference:** A-14, FR-ANA-7, §8 scope ("Balances are all-time and ignore date filters")
- **Files and functions:** `src/domain/analytics/analytics.ts:582-609` (`computePureAnalytics`); text in `src/features/analytics/ui/AnalyticsView.tsx:641-643`
- **Current behaviour:** The figure is computed from filtered expenses and filtered settlements. Category and amount filters do not apply to settlements, so the two sides no longer match.
- **Expected behaviour:** Outstanding balances come from the all-time ledger.
- **Gap:** With "This month", last month's unpaid debts vanish. With a category filter, a payment for another category can appear as a debt in the wrong direction.
- **Why it matters:** It is a money figure that people act on, and it contradicts the Balances tab.
- **Recommended change:** Compute it from unfiltered live rows, limited only by group. Label it "Outstanding now (all time)".
- **Implementation pattern:** Pass the unfiltered arrays to the same loop. They are already loaded.
- **Algorithm or logic:** for each selected group: `computeLedger(members, allExpenses, allSettlements)`; sum the suggestions.
- **Code example:** [RC-10](RECOMMENDED_CHANGES.md#rc-10--remaining-to-settle-is-wrong-whenever-a-filter-is-on)
- **Tests required:** Property test: for any date, category, member or amount filter, the figure equals the sum of ledger suggestions for the same groups. Example test with a debt from last month under "This month".
- **Dependencies and risks:** Uses the live filter from F-01. The settlement pie mixes a filtered "settled" total with this all-time figure, so label both or drop the remaining slice.

### F-11 · The financial rules are not tested where they run

**High** · Testing · Mandatory

- **Design reference:** §14.1, §14.3, INV-7 to INV-13
- **Files and functions:** `src/infrastructure/**/*.ts` (no tests except `db/aggregate.test.ts`); `src/application/use-cases/expenses/expense-use-cases.test.ts:30-110`, `:205-245`; `src/application/use-cases/groups/groups-and-invitations.test.ts`; `tests/integration/auth-neon.test.ts`
- **Current behaviour:** 68 unit tests pass. The pure domain tests are good. But locks, membership checks, version checks, idempotency, the cap, former-member rules and audit writes live in the Prisma repositories, and the use-case tests replace those with fakes that return fixed answers.
- **Expected behaviour:** The authorization matrix, constraints, concurrency, idempotency and audit tests listed in §14.3.
- **Gap:** None of the §14.3 list exists. Example: the new "unsettled clear is refused" test (16 Dec) passes because the *fake* returns `OUTSTANDING_BALANCE` for one hard-coded group id. Deleting the real guard would not fail it. The single-use invitation "race" also runs on an in-memory fake.
- **Why it matters:** F-01, F-02, F-06 and F-07 all passed a green test run. The next one will too.
- **Recommended change:** Add a small integration suite against real PostgreSQL in CI. Start with the paths in this review, not with full coverage.
- **Implementation pattern:** A PostgreSQL service container in GitHub Actions, `prisma migrate deploy` once, and fresh users and groups per test. No mocks, no test framework beyond Vitest.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-11](RECOMMENDED_CHANGES.md#rc-11--the-financial-rules-are-not-tested-where-they-run)
- **Tests required:** This is the test work. Minimum first set: authorization matrix, two-editor version race, two-settlement cap race, idempotent replay, single-use invitation race, audit row count, each trigger and CHECK, and every case listed under F-01 to F-07. Also strengthen `compute-ledger.test.ts`: assert `pairs`, and make the percentage property fail instead of returning early when the split is rejected.
- **Dependencies and risks:** F-12 (CI must run) and F-08 (safe target). Keep the fake-based tests for use-case wiring, but rename those that claim to prove a rule.

### F-12 · Billo is not under version control, so CI has never run

**High** · Process · Mandatory

- **Design reference:** §15.1 (Version control), §15.2
- **Files and functions:** Project root (no `.git`); `.github/workflows/ci.yml`
- **Current behaviour:** There is no git repository. A workflow file exists but nothing can trigger it. During this review, six files changed in the working folder with no record of what changed or why.
- **Expected behaviour:** Git with `main` always deployable, and CI on each change.
- **Gap:** Missing entirely.
- **Why it matters:** No undo, no history and no gate. Several AI tools edit this folder, so a bad overwrite is currently permanent.
- **Recommended change:** `git init`, confirm `.env` and `.env.local` are ignored (they are, in `.gitignore`), make a first commit, push to a **private** repository, and protect `main` with the CI job.
- **Implementation pattern:** Not applicable.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-12](RECOMMENDED_CHANGES.md#rc-12--billo-is-not-under-version-control-so-ci-has-never-run)
- **Tests required:** CI passes on the first push. Expect the audit step to fail until F-38 is handled.
- **Dependencies and risks:** None. Do this first.

### F-13 · Network failures are silent, and the offline banner makes a false promise

**High** · Error handling · Mandatory

- **Design reference:** §9.5 (action error and offline rows), A-8
- **Files and functions:** `src/components/OfflineBanner.tsx:35`; `src/features/expenses/ui/AddExpenseDialog.tsx:303-355`; `src/features/settlements/ui/SettleUpDialog.tsx:150-183`; `ExpensesTabPanel.tsx` (restore handlers near `:950-1030`, bulk handler near `:1088`); `GroupDetailView.tsx:182-328`
- **Current behaviour:** Handlers use `try/finally` with no `catch`. If the request fails, the button simply becomes clickable again. Restore handlers have no `try` at all, so a failure leaves them disabled. The banner says "Financial changes are disabled", but nothing else reads the online state.
- **Expected behaviour:** A visible message saying what happened, and disabled financial buttons while offline.
- **Gap:** No failure path on the client.
- **Why it matters:** The natural reaction to silence is to press Save again. Creating an expense has no idempotency key, so the second press can record it twice.
- **Recommended change:** One helper that turns a thrown action into a normal error result, and one shared `useIsOnline()` hook.
- **Implementation pattern:** Wrap calls; keep the existing `res.ok` handling.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-13](RECOMMENDED_CHANGES.md#rc-13--network-failures-are-silent-and-the-offline-banner-makes-a-false-promise)
- **Tests required:** Component or E2E test with the network blocked: message appears, buttons recover, and the Save button is disabled when offline.
- **Dependencies and risks:** Do F-05 first, or retrying a settlement may use a new key. See F-50 for making expense creation retry-safe.

---

## 6. Medium and low-priority findings

### F-14 · The raw auth route skips the five-failures-per-email limit

**Medium** · Security · Mandatory

- **Design reference:** FR-AUTH-7 AC, §13.5
- **Files and functions:** `src/app/api/auth/[...all]/route.ts`; `src/composition/auth.ts:96-118` (`handleAuthPost`); `src/infrastructure/auth/better-auth.ts:37-52`
- **Current behaviour:** `POST /api/auth/sign-in/email` reaches Better Auth directly. Only its own limit applies: 20 per 15 minutes per IP. Billo's 5-failures-per-email rule lives in `sign-in-user.ts` and is never called.
- **Expected behaviour:** Every password attempt counts towards the per-email limit.
- **Gap:** A second, unguarded door. No client code in `src` calls `/api/auth/*`; all auth goes through Server Actions, which use `auth.api.*` directly.
- **Why it matters:** An attacker can try one friend's password from several addresses without the per-email stop.
- **Recommended change:** Close the route to everything the app does not use.
- **Implementation pattern:** Allow-list, not deny-list, so future Better Auth endpoints stay closed by default.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-14](RECOMMENDED_CHANGES.md#rc-14--the-raw-auth-route-skips-the-five-failures-per-email-limit)
- **Tests required:** POST to `/sign-in/email` and `/sign-up/email` returns 404. Sign in, sign out, reset and "sign out everywhere" still work through the UI.
- **Dependencies and risks:** Needed before F-09's invite-only rule. Adjust if a browser auth client is ever added.

### F-15 · The "next" link after sign-in can send a user to another website

**Medium** · Security · Mandatory

- **Design reference:** §13.1 (phishing)
- **Files and functions:** `src/features/auth/ui/SignInForm.tsx:22`; `src/features/auth/ui/SignUpForm.tsx:23` (two copies of `safeNextPath`)
- **Current behaviour:** Only a leading `//` is blocked. `/\evil.example` and `/<tab>/evil.example` pass, and the URL standard resolves both to `https://evil.example/` (checked in Node).
- **Expected behaviour:** Only paths inside Billo.
- **Gap:** A string check where a URL parse is needed. Browser behaviour was not tested.
- **Why it matters:** A crafted link shows the real Billo sign-in page, then lands the friend on a copy that asks for the password "again".
- **Recommended change:** One shared function that parses the value and compares the origin.
- **Implementation pattern:** Parse, do not pattern-match. A security rule should have one copy.
- **Algorithm or logic:** resolve against a dummy origin; accept only if the origin is unchanged.
- **Code example:** [RC-15](RECOMMENDED_CHANGES.md#rc-15--the-next-link-after-sign-in-can-send-a-user-to-another-website)
- **Tests required:** Table test: `//x`, `/\x`, `/<tab>/x`, `https://x`, an array, `undefined`, and a valid `/invite/abc`.
- **Dependencies and risks:** Use it in `sign-in/page.tsx` too, so a signed-in visitor with a valid `next` is sent there.

### F-16 · Unexpected server errors disappear without a log line

**Medium** · Error handling / operations · Mandatory

- **Design reference:** §11.6 (`INTERNAL` is "logged with a request id"), §15.6
- **Files and functions:** 33 bare `catch {` blocks, for example `src/features/expenses/actions.ts:164-375` (9), `src/features/groups/actions.ts:46-269` (11), `src/features/appearance/actions.ts:70-178` (5), `src/features/auth/actions.ts:82-131` (4), `src/features/ledger/actions.ts:19,29`, `src/features/activity/actions.ts:53`, `src/features/analytics/actions.ts:51`
- **Current behaviour:** Any exception becomes a generic message and is dropped. Only sign-up and sign-in log.
- **Expected behaviour:** One error line with a request id and the action name.
- **Gap:** An INV-4 failure or a trigger rejection, the two events most worth knowing about, would leave no trace.
- **Why it matters:** The first production bug would be impossible to diagnose.
- **Recommended change:** One helper used in every catch.
- **Implementation pattern:** Log the error class and Prisma code only. Prisma messages can contain field values, which §13.10 forbids in logs.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-16](RECOMMENDED_CHANGES.md#rc-16--unexpected-server-errors-disappear-without-a-log-line)
- **Tests required:** One test that a throwing use case logs once and returns the reference. One lint rule or grep in CI that no bare `catch {` remains in `features/*/actions.ts`.
- **Dependencies and risks:** None.

### F-17 · Settlement actions and three read actions accept unvalidated input

**Medium** · Validation · Mandatory

- **Design reference:** §11.6 steps 1 and 5, §13.4
- **Files and functions:** `src/features/settlements/actions.ts:27-84`; `getAnalyticsReportAction` (`src/features/analytics/actions.ts`), `listActivityFeedAction` (`src/features/activity/actions.ts`), `getExpenseHistoryAction` (`src/features/expenses/actions.ts`)
- **Current behaviour:** Settlement actions have no Zod schema and no `try/catch`. TypeScript types do not exist at run time, so a malformed request or a database error throws to the client. Array inputs elsewhere have no upper bound.
- **Expected behaviour:** Every action parses with Zod and never throws for expected failures.
- **Gap:** The expense and group actions already do this. The newer ones do not.
- **Why it matters:** The money-moving action is the least defended one. Domain and database checks still hold, so this is a robustness gap and not a way to corrupt balances.
- **Recommended change:** Add `src/features/settlements/schemas.ts`, use it like the expense schemas, and wrap both actions.
- **Implementation pattern:** Copy the existing expense action shape.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-17](RECOMMENDED_CHANGES.md#rc-17--settlement-actions-and-three-read-actions-accept-unvalidated-input)
- **Tests required:** Each malformed field returns `VALIDATION_FAILED` and never throws.
- **Dependencies and risks:** None.

### F-18 · Any active member can clear the whole group, including other people's settlements

**Medium** · Authorization / product decision · Mandatory

- **Design reference:** C-26, §6.9, §13.3 (owner only), DR-009
- **Files and functions:** `src/infrastructure/expenses/prisma-expense-repo.ts:803-807` (uses `canEditExpense`)
- **Current behaviour:** The permission is the same as for editing one expense. Since 16 Dec the group must be settled, unless it has only leftover settlements, where anyone can void all of them.
- **Expected behaviour:** Only the group owner can clear.
- **Gap:** Bulk clearing bypasses the party rule for voids. Cleared expenses have no restore.
- **Why it matters:** The settled-first guard removes most of the money risk. What remains is one member erasing the visible history for everyone.
- **Recommended change:** **Decided (D3): owner only,** for Clear all and for resetting leftover settlements. Archive all, Restore all and single restore stay open to every active member, because they are reversible. Enforce it in `canClearGroup` on the server and hide the button for everyone else.
- **Implementation pattern:** A pure policy next to `canArchiveGroup`, like every other rule.
- **Algorithm or logic:** allow if ACTIVE and role is OWNER.
- **Code example:** [RC-18](RECOMMENDED_CHANGES.md#rc-18--any-active-member-can-clear-the-whole-group-including-other-peoples-settlements)
- **Tests required:** Policy table plus one integration test for a member and an owner, and one for resetting leftover settlements as a member (refused).
- **Dependencies and risks:** None. Combine with the typed confirmation from F-04.

### F-19 · Clear all is permanently blocked once anyone has left the group

**Medium** · Expense lifecycle · Mandatory

- **Design reference:** INV-11; owner decision on Clear all
- **Files and functions:** `src/infrastructure/expenses/prisma-expense-repo.ts:863-896`
- **Current behaviour:** Every expense and every settlement that ever involved a former member causes `FORMER_MEMBER_AFFECTED`.
- **Expected behaviour:** Refuse only if a former member's *balance* would change.
- **Gap:** The per-expense rule is right for editing one expense. It is wrong for a full reset, where all nets go from 0 to 0.
- **Why it matters:** One departed friend makes the feature unusable forever in that group.
- **Recommended change:** Replace both loops with one check on `netsBefore`.
- **Implementation pattern:** Less code than today.
- **Algorithm or logic:** After a clear every net is 0, so a former member is affected exactly when their net before is not 0.
- **Code example:** [RC-19](RECOMMENDED_CHANGES.md#rc-19--clear-all-is-permanently-blocked-once-anyone-has-left-the-group)
- **Tests required:** Former member at net 0: clear succeeds. Former member with a non-zero net (possible with leftover settlements): refused.
- **Dependencies and risks:** Correct only once F-01 is in, because archived rows must not be in `netsBefore`.

### F-20 · Archived expenses can still be edited and deleted through the server

**Medium** · Expense lifecycle · Mandatory

- **Design reference:** Owner decision (archived expenses are set aside and recoverable); §7.2
- **Files and functions:** `src/infrastructure/expenses/prisma-expense-repo.ts:167` (`updateExpense`), `:331` (`deleteExpense`)
- **Current behaviour:** Both check `deletedAt` and `version`, never `archivedAt`. The screen offers no such button, but a stale tab or a direct call works.
- **Expected behaviour:** Restore first, then edit or delete.
- **Gap:** Missing state check.
- **Why it matters:** A stale tab could change or delete something the group agreed to set aside. It would then come back different on Restore all.
- **Recommended change:** Refuse with a clear message.
- **Implementation pattern:** One more guard next to the `deletedAt` check in both functions.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-20](RECOMMENDED_CHANGES.md#rc-20--archived-expenses-can-still-be-edited-and-deleted-through-the-server)
- **Tests required:** Integration: update and delete of an archived expense are refused, with no audit row.
- **Dependencies and risks:** F-07 bumps `version` on archive, so a stale tab is also caught by INV-13.

### F-21 · A removed member can walk back in with their own invitation link

**Medium** · Membership / security · Mandatory

- **Design reference:** C-22 / DR-005, A-12, §5.3
- **Files and functions:** `src/infrastructure/groups/prisma-group-repo.ts:414` (`leaveGroup`), `:469` (`removeMember`); `src/infrastructure/groups/prisma-invitation-repo.ts:199` (`acceptInvitation`)
- **Current behaviour:** Any member can create a link with up to 10 uses. Removal does not revoke it, and acceptance reactivates a REMOVED membership.
- **Expected behaviour:** Removal ends access until someone still in the group invites them again.
- **Gap:** Open invitations outlive their creator's membership.
- **Why it matters:** The owner removes someone, and that person rejoins in one click.
- **Recommended change:** Revoke the departing member's open invitations in the same transaction.
- **Implementation pattern:** One `updateMany` in both functions.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-21](RECOMMENDED_CHANGES.md#rc-21--a-removed-member-can-walk-back-in-with-their-own-invitation-link)
- **Tests required:** Create a 5-use link, remove the creator, accept as that user, expect `INVITATION_INVALID`.
- **Dependencies and risks:** A removed member could still use a link created by somebody else. Accept this and document it, since A-12 allows rejoining by invitation.

### F-22 · A failed load looks like "all settled" or signs you out

**Medium** · Error handling · Mandatory

- **Design reference:** §9.5
- **Files and functions:** `src/app/(app)/dashboard/page.tsx:48-58`; `src/app/(app)/groups/page.tsx:10-12`; `src/app/(app)/groups/[groupId]/page.tsx`; analytics and activity pages; `src/features/ledger/ui/BalancesTabPanel.tsx:129`
- **Current behaviour:** If the ledger query returns an error, the dashboard shows ₹0.00 and "All square". The groups page redirects to sign-in on any failure. A missing ledger shows "No balances yet".
- **Expected behaviour:** An error with a retry.
- **Gap:** Error and empty are treated as the same state.
- **Why it matters:** Showing ₹0.00 when the truth is unknown is the worst way for a money app to fail.
- **Recommended change:** Throw on unexpected failures so Next.js shows `error.tsx`. Redirect only on `UNAUTHENTICATED`.
- **Implementation pattern:** Use the framework's error boundary.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-22](RECOMMENDED_CHANGES.md#rc-22--a-failed-load-looks-like-all-settled-or-signs-you-out)
- **Tests required:** Page-level test or E2E with a failing use case: the error screen appears, and no ₹0.00.
- **Dependencies and risks:** Confirm `src/app/(app)/error.tsx` has a retry button.

### F-23 · Filters that are typed but not applied change labels and later apply themselves

**Medium** · UI correctness · Mandatory

- **Design reference:** FR-EXP-8
- **Files and functions:** `src/features/expenses/ui/ExpensesTabPanel.tsx:138`, `:144-148`, `:176-184`, `:270`
- **Current behaviour:** `hasActiveFilters` reads the input fields. Typing a date shows "Filtered total" above unfiltered data, stops fresh data from being shown, and the next poll applies the unfinished filter.
- **Expected behaviour:** Labels and data describe the same applied filter.
- **Gap:** Draft and applied filters share one state.
- **Why it matters:** A total with the wrong label is misread as fact.
- **Recommended change:** Keep a separate `appliedFilters`, set only when results arrive.
- **Implementation pattern:** One extra `useState`.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-23](RECOMMENDED_CHANGES.md#rc-23--filters-that-are-typed-but-not-applied-change-labels-and-later-apply-themselves)
- **Tests required:** Component test: type without applying, then refresh; label and rows stay unfiltered.
- **Dependencies and risks:** Same file as F-04. Do them together if convenient.

### F-24 · A version conflict throws away the edit

**Medium** · Concurrency / UI · Mandatory

- **Design reference:** §7.4 X6, INV-13, §9.5
- **Files and functions:** `src/features/expenses/ui/AddExpenseDialog.tsx:317-322`
- **Current behaviour:** The server check is correct. On `STALE_VERSION` the dialog closes and the typed values are lost, although the message says "review and save again".
- **Expected behaviour:** The dialog stays open with the latest values available.
- **Gap:** UI handling only.
- **Why it matters:** The person who loses the race has to retype everything.
- **Recommended change:** Keep the dialog open, refresh the list behind it, show the message, and offer "Load latest version".
- **Implementation pattern:** An inline alert with one button. No merge tool.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-24](RECOMMENDED_CHANGES.md#rc-24--a-version-conflict-throws-away-the-edit)
- **Tests required:** Two contexts edit the same expense: the second sees the message and still sees their text.
- **Dependencies and risks:** F-05, so that the refresh does not reset the form.

### F-25 · History and activity leave out important changes

**Medium** · Auditability (display) · Mandatory

- **Design reference:** FR-EXP-7, §7.3, §9.4
- **Files and functions:** `src/features/expenses/ui/ExpenseHistoryDialog.tsx:144-172`; `src/infrastructure/activity/prisma-activity-repo.ts:49`; `src/infrastructure/groups/prisma-group-repo.ts:163`
- **Current behaviour:** The history shows description, amount, payer and category changes, but not date, split method, participants or shares. Activity is capped at 60 rows with no "load more", and Clear all writes one row per expense and settlement.
- **Expected behaviour:** Every change is visible, with actor and time.
- **Gap:** The stored snapshots already contain the missing fields. Only the screen omits them.
- **Why it matters:** "Who changed my share?" is the question the history exists to answer.
- **Recommended change:** Render the missing fields. Say "Showing the latest 60" or add a cursor. Give archived items a history link.
- **Implementation pattern:** Extend the existing list of comparisons.
- **Algorithm or logic:** share diff: for the union of user ids, show those whose `sharePaise` differs or is missing on one side.
- **Code example:** [RC-25](RECOMMENDED_CHANGES.md#rc-25--history-and-activity-leave-out-important-changes)
- **Tests required:** Component test with a share-only edit and a participant removal.
- **Dependencies and risks:** F-07 adds archive and restore entries.

### F-26 · Remove, Leave, Transfer ownership and Archive group act on one click

**Medium** · UI safety · Mandatory

- **Design reference:** §9.5; C-2, C-22
- **Files and functions:** `src/features/groups/ui/GroupDetailView.tsx:657`, `:710`, `:871`, `:907`
- **Current behaviour:** No confirmation.
- **Expected behaviour:** A short confirmation for actions that remove access or control.
- **Gap:** Missing dialog.
- **Why it matters:** A mis-tap on a phone hands over ownership. The former owner cannot take it back.
- **Recommended change:** One small `ConfirmDialog` used in four places.
- **Implementation pattern:** Reuse the MUI dialog style already in the app.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-26](RECOMMENDED_CHANGES.md#rc-26--remove-leave-transfer-ownership-and-archive-group-act-on-one-click)
- **Tests required:** E2E or component: Cancel performs no call.
- **Dependencies and risks:** None.

### F-27 · "Select all" drops a former participant and then saving fails

**Medium** · UI correctness · Mandatory

- **Design reference:** INV-11, §7.4 X5
- **Files and functions:** `src/features/expenses/ui/AddExpenseDialog.tsx:514`, `:568-572`
- **Current behaviour:** The button replaces the selection with active members only. A former member's checkbox is disabled, so they cannot be added back.
- **Expected behaviour:** A former participant stays in the split.
- **Gap:** The button ignores `initialExpense` participants.
- **Why it matters:** The edit can only be abandoned. The server protects the data, so there is no money risk.
- **Recommended change:** Keep former participants that are already selected.
- **Implementation pattern:** One line.
- **Algorithm or logic:** new selection = active ids ∪ (current selection ∩ former ids).
- **Code example:** [RC-27](RECOMMENDED_CHANGES.md#rc-27--select-all-drops-a-former-participant-and-then-saving-fails)
- **Tests required:** Component test with one former participant.
- **Dependencies and risks:** None.

### F-28 · Category chart hides everything after the top five

**Medium** · Analytics display · Mandatory

- **Design reference:** FR-ANA-3, INV-12, §10.7.7
- **Files and functions:** `src/features/analytics/ui/AnalyticsCharts.tsx:501`, `:52`, `:1223`
- **Current behaviour:** `categories.slice(0, 5)` with no "Other", in both the chart and its table. Series colours repeat after eight. One label shows the internal id "INV-12" to users.
- **Expected behaviour:** The parts add up to the total shown.
- **Gap:** Silent truncation.
- **Why it matters:** Percentages that do not reach 100% make the whole page look wrong.
- **Recommended change:** Group the rest into "Other", list all rows in the table view, and replace the internal label.
- **Implementation pattern:** Aggregate in the pure domain function, not in the SVG.
- **Algorithm or logic:** top five, plus Other = total − Σ top five.
- **Code example:** [RC-28](RECOMMENDED_CHANGES.md#rc-28--category-chart-hides-everything-after-the-top-five)
- **Tests required:** Unit test: rows always sum to total spending for 1, 5, 6 and 12 categories.
- **Dependencies and risks:** The app already has a category named "Other", so the rollup needs a different label.

### F-29 · Accessibility gaps against the WCAG 2.2 AA target

**Medium** · Accessibility · Mandatory

- **Design reference:** A-15, §9.6
- **Files and functions:** `AddExpenseDialog.tsx:485`, `:591`, `:612`; `AppShell.tsx:211`, `:447`; `GroupDetailView.tsx` tabs; `AnalyticsCharts.tsx`; small targets at `AddExpenseDialog.tsx:491`, `:515`, `BalancesTabPanel.tsx` Void button
- **Current behaviour:** Share inputs have `aria-label` on the wrapper and not on the input. Category chips show selection by style only. Navigation has no `aria-current`. Tabs are not linked to panels. Charts have a generic label and no summary. Several targets are under 44 px.
- **Expected behaviour:** §9.6 as written.
- **Gap:** Found by reading. No screen reader or axe run was possible on signed-in pages.
- **Why it matters:** A screen-reader user cannot tell whose share they are entering.
- **Recommended change:** Attribute-level fixes, listed in the code column.
- **Implementation pattern:** MUI `slotProps.htmlInput`.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-29](RECOMMENDED_CHANGES.md#rc-29--accessibility-gaps-against-the-wcag-22-aa-target)
- **Tests required:** Enable the signed-in axe test (F-41) and assert the share inputs by accessible name.
- **Dependencies and risks:** F-41 for automated proof.

### F-30 · Pair balances read as debts to pay

**Medium** · UI wording (financial) · Mandatory

- **Design reference:** §6.8 (pair figures are history; suggestions are what to pay)
- **Files and functions:** `src/features/ledger/ui/BalancesTabPanel.tsx` ("Direct history between members", about `:524-575`)
- **Current behaviour:** "X owes Y ₹…", described as "from shared expenses before transfer simplification". The figure also includes settlements and can differ from the suggested payment.
- **Expected behaviour:** Wording that cannot be mistaken for an instruction.
- **Gap:** Under OD-5a a pair can show "owes" although both people are settled overall.
- **Why it matters:** Someone pays the pair figure and the suggestion.
- **Recommended change:** "Between Asha and Bharat: net ₹X in Asha's favour, including settlements. To settle, use Suggested payments." Label removed members as former.
- **Implementation pattern:** Copy change.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-30](RECOMMENDED_CHANGES.md#rc-30--pair-balances-read-as-debts-to-pay)
- **Tests required:** None beyond existing.
- **Dependencies and risks:** Record OD-5a first (DD-11).

### F-31 · Small required screen elements are missing

**Medium** · Functional completeness · FR-BAL-3 mandatory; the rest optional

- **Design reference:** FR-BAL-3, §9.3, §9.4
- **Files and functions:** `src/features/ledger/ui/BalancesTabPanel.tsx`; `src/features/groups/ui/GroupsListView.tsx`; `src/app/(app)/dashboard/page.tsx`; `src/components/AppShell.tsx:381`
- **Current behaviour:** Missing: total owed and total owing in a group; net per group on the groups list; recent activity on the dashboard; a real quick add (the "+" only opens the groups page); an Activity tab inside a group; a balances side panel at md and wider.
- **Expected behaviour:** Each is listed in §9.
- **Gap:** FR-BAL-3 is a confirmed requirement. The others are layout items.
- **Why it matters:** Limited. The information is reachable elsewhere.
- **Recommended change:** Build FR-BAL-3 and net per group. For the rest, either build them or strike them from §9 (decision D5). I would strike the side panel and the in-group Activity tab, since the global feed filters by group.
- **Implementation pattern:** Use figures already computed. No new queries for FR-BAL-3.
- **Algorithm or logic:** total owed = Σ positive nets; total owing = |Σ negative nets|. Equal by INV-4.
- **Code example:** [RC-31](RECOMMENDED_CHANGES.md#rc-31--small-required-screen-elements-are-missing)
- **Tests required:** The Goa Trip fixture shows ₹1,916.67 for both totals.
- **Dependencies and risks:** D5.

### F-32 · Repeating a settlement key with a different amount reports success for the old amount

**Medium** · Settlements · Mandatory

- **Design reference:** FR-SET-4, §6.7
- **Files and functions:** `src/infrastructure/settlements/prisma-settlement-repo.ts:35-50`
- **Current behaviour:** A known key returns the original record without comparing the details. The screen says "Settlement was already recorded".
- **Expected behaviour:** A replay is the same request sent again. A different payload is not a replay.
- **Gap:** No comparison.
- **Why it matters:** After a lost reply, someone lowers the amount and presses Save. They believe the new amount was recorded. It was not.
- **Recommended change:** Compare payer, payee, amount and date. If they differ, refuse and state what was recorded.
- **Implementation pattern:** Select four more columns in the existing lookup.
- **Algorithm or logic:** same key and same payload: return the original. Same key and different payload: `VALIDATION_FAILED`.
- **Code example:** [RC-32](RECOMMENDED_CHANGES.md#rc-32--repeating-a-settlement-key-with-a-different-amount-reports-success-for-the-old-amount)
- **Tests required:** Integration: identical replay returns the same id with no new audit row; changed amount is refused.
- **Dependencies and risks:** None.

### F-33 · Some controls ignore the chosen palette

**Medium** · Theme engine · Mandatory

- **Design reference:** §10.8 (MUI mapping), T-3, T-8
- **Files and functions:** `src/theme/mui/theme.ts:60-137`; `src/theme/palettes/static-billo.ts`; `src/theme/tokens/css-vars.ts:31` (`tokensToCssText`)
- **Current behaviour:** MUI's own palette slots are filled from fixed Billo colours. Checkboxes, default spinners, the page-load bar, helper text and table borders stay indigo under every other palette.
- **Expected behaviour:** Every component follows the active palette.
- **Gap:** The generated CSS sets `--billo-*` variables only, not `--mui-palette-*`.
- **Why it matters:** This is the most visible theme defect. A user who picks another palette still sees the default colour on the checkboxes of the main form.
- **Recommended change:** Emit aliases for the MUI slots in the same style block.
- **Implementation pattern:** Extend the existing generator. Do not rebuild the MUI theme per palette.
- **Algorithm or logic:** for each scheme, map primary, secondary, error, warning, info, success, text, divider and background to the generated tokens.
- **Code example:** [RC-33](RECOMMENDED_CHANGES.md#rc-33--some-controls-ignore-the-chosen-palette)
- **Tests required:** Unit: the CSS for a non-default palette contains its own primary in `--mui-palette-primary-main`. One browser check that a checkbox computes to that colour.
- **Dependencies and risks:** Relies on unlayered styles overriding `@layer mui`. That follows from CSS rules but was not tested in a browser, so check it first.

### F-34 · Sticky bars are too see-through for reliable contrast

**Medium** · Accessibility / theme · Mandatory

- **Design reference:** §9.2 ("a fill opacity of at least 85%")
- **Files and functions:** `src/theme/engine/generate-theme.ts:392` (`glassAlpha` 0.54 light, 0.48 dark); `src/components/AppShell.tsx:326` and the bottom navigation near `:430`
- **Current behaviour:** Both bars use the card glass fill. Calculated worst-case label contrast over content passing beneath is about 2.1:1 to 3.1:1 before blur.
- **Expected behaviour:** At least 4.5:1.
- **Gap:** One token serves two purposes.
- **Why it matters:** This is the main navigation on phones.
- **Recommended change:** Keep the card token. Give the two bars a 90% fill.
- **Implementation pattern:** `color-mix` on an existing token.
- **Algorithm or logic:** Measured minimum at 90%: 4.99:1 light, 8.56:1 dark, across the built-in palettes.
- **Code example:** [RC-34](RECOMMENDED_CHANGES.md#rc-34--sticky-bars-are-too-see-through-for-reliable-contrast)
- **Tests required:** Add "bar fill over text.primary and primary.main" to the contrast test.
- **Dependencies and risks:** None.

### F-35 · The saved light or dark choice flashes on a new device

**Medium** · Theme engine · Mandatory

- **Design reference:** §10.10 items 2–3, T-7, T-14
- **Files and functions:** `src/app/layout.tsx:48-72`; `src/components/AppShell.tsx:60-65`; `src/app/(app)/layout.tsx:23`
- **Current behaviour:** The palette is correct on the first frame. The mode is read from this browser's storage and corrected from the database after the page becomes interactive.
- **Expected behaviour:** The first frame is already in the saved mode.
- **Gap:** The root layout loads the user's appearance but does not use `themeMode`.
- **Why it matters:** A white flash for dark-mode users on each new device.
- **Recommended change:** Seed the stored mode before MUI's script runs.
- **Implementation pattern:** A one-line inline script whose value comes from a fixed set, so nothing user-typed is injected.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-35](RECOMMENDED_CHANGES.md#rc-35--the-saved-light-or-dark-choice-flashes-on-a-new-device)
- **Tests required:** Playwright: empty storage, system light, saved DARK, assert `data-billo-scheme="dark"` on the first screenshot.
- **Dependencies and risks:** If F-40 moves to a nonce, this script needs it too. The `billo_mode` cookie in §10.10 was never built. Update the design rather than build it.

### F-36 · Input outlines are too faint

**Medium** · Accessibility / theme · Mandatory

- **Design reference:** §9.6 (component boundaries at least 3:1), §10.7.3
- **Files and functions:** `src/theme/mui/theme.ts:229-235`
- **Current behaviour:** Uses `border.default`, calculated at 1.6:1 to 1.7:1.
- **Expected behaviour:** `border.strong`, calculated at 4.2:1 or better.
- **Gap:** Wrong token.
- **Why it matters:** Form fields are hard to find for low-vision users.
- **Recommended change:** Swap the token.
- **Implementation pattern:** One line.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-36](RECOMMENDED_CHANGES.md#rc-36--input-outlines-are-too-faint)
- **Tests required:** One assertion on the theme override.
- **Dependencies and risks:** None.

### F-37 · An unsaved palette preview stays after leaving the page

**Medium** · Theme engine · Mandatory

- **Design reference:** §10.9
- **Files and functions:** `src/theme/ui/PaletteEditorPanel.tsx:239-249`
- **Current behaviour:** "Preview across app" writes to the global style element. Nothing restores it when the editor unmounts. Found by reading.
- **Expected behaviour:** Leaving without saving restores the saved palette.
- **Gap:** Missing cleanup.
- **Why it matters:** The app appears to have saved a palette that it did not.
- **Recommended change:** Restore on unmount.
- **Implementation pattern:** An effect cleanup that reads the latest saved values from a ref.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-37](RECOMMENDED_CHANGES.md#rc-37--an-unsaved-palette-preview-stays-after-leaving-the-page)
- **Tests required:** E2E: preview, navigate, compare one CSS variable with the saved palette.
- **Dependencies and risks:** None.

### F-38 · The dependency audit fails, so CI will be red from the first run

**Medium** · Dependencies · Mandatory

- **Design reference:** §13.11, §15.2
- **Files and functions:** `package.json`; `pnpm-lock.yaml`; `.github/workflows/ci.yml` (last step)
- **Current behaviour:** `pnpm audit` reports 2 critical, 5 high and 5 moderate advisories. Both criticals are `tinypool` under `vitest`. The highs are `postcss` under `next` (two), `deepmerge-ts` and `effect` under the `prisma` command-line tool, and `zod` 3.25.76.
- **Expected behaviour:** No unexplained high or critical advisories.
- **Gap:** Only `zod` runs on user input in production. The others are used at build or test time.
- **Why it matters:** A permanently red gate gets ignored.
- **Recommended change:** Bound every array schema now (F-17). Upgrade Vitest to 4.1.12 or later, and refresh `next` and `prisma`. Plan Zod 4 as its own small change. For what remains, record each advisory id with a reason and a review date.
- **Implementation pattern:** Explicit ignore list, never a lowered audit level.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-38](RECOMMENDED_CHANGES.md#rc-38--the-dependency-audit-fails-so-ci-will-be-red-from-the-first-run)
- **Tests required:** The full unit suite and a production build pass after each upgrade. `pnpm audit --audit-level=high` exits 0.
- **Dependencies and risks:** Check the PostCSS override with a build. Whether the Zod advisory applies to Billo's schemas was not confirmed, so bounding the arrays is a precaution.

### F-39 · No backups, migration job or runbook

**Medium** · Deployment readiness · Mandatory before production

- **Design reference:** §15.2–§15.6, §12.13, §14.6
- **Files and functions:** `.github/workflows/ci.yml`; `package.json` (no `engines`); missing: deploy and backup workflows, `planning/` drill record, runbook
- **Current behaviour:** A production build succeeds in an isolated copy (13 routes, first-load script 103–255 kB). CI has no build step, database, E2E or migration job. There is no backup, and no restore has been tried.
- **Expected behaviour:** The minimum set in §15 before friends rely on it.
- **Gap:** Phase 12 of the design has not been done.
- **Why it matters:** With real money records, an untested backup is the only item here that cannot be fixed afterwards.
- **Recommended change:** Add a CI build step; a manual "migrate production" workflow; a nightly encrypted `pg_dump`; one restore drill; a one-page runbook; `"engines": { "node": ">=22" }`.
- **Implementation pattern:** GitHub Actions only. No monitoring product, no staging environment beyond Vercel previews.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-39](RECOMMENDED_CHANGES.md#rc-39--no-backups-migration-job-or-runbook)
- **Tests required:** Restore one dump into a new Neon branch and recompute balances for every group (§15.5 step 4).
- **Dependencies and risks:** F-12. `pg_dump` must be at least the server's major version.

### F-40 · Production allows inline and eval scripts

**Medium** · Security · `unsafe-eval` mandatory; nonce optional

- **Design reference:** §13.9
- **Files and functions:** `next.config.ts` (Content-Security-Policy)
- **Current behaviour:** `script-src 'self' 'unsafe-inline' 'unsafe-eval'` in every environment.
- **Expected behaviour:** A policy without third-party origins (met), and a nonce for the inline theme script.
- **Gap:** The policy would not stop an injected inline script. React escapes user text, and the review found no injection point.
- **Why it matters:** Defence in depth only.
- **Recommended change:** Remove `unsafe-eval` in production now. Treat the nonce as optional, since it needs middleware and changes how pages are rendered.
- **Implementation pattern:** Environment check in the existing array.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-40](RECOMMENDED_CHANGES.md#rc-40--production-allows-inline-and-eval-scripts)
- **Tests required:** Production build: open each page and check the browser console for policy errors.
- **Dependencies and risks:** None.

### F-41 · E2E tests are skipped, unclean, and at least one is out of date

**Medium** · Testing · Mandatory (four journeys); the rest optional

- **Design reference:** §14.4
- **Files and functions:** `tests/e2e/auth-flow.spec.ts:34`, `:39`; `tests/e2e/responsive-axe.spec.ts:14`; `playwright.config.ts`
- **Current behaviour:** Signed-in tests run only with `RUN_DB_E2E=1`, and CI never starts Playwright. `auth-flow` expects "Welcome, E2E Friend", but the page says "Welcome back, …". `responsive-axe` lists the heading "Create your account" but never checks it; the page says "Create account".
- **Expected behaviour:** The eight journeys in §14.4, running somewhere automatically.
- **Gap:** No journey that involves money exists.
- **Why it matters:** The bugs in F-04, F-05 and F-13 are exactly what a browser test finds.
- **Recommended change:** Fix the stale expectation. Add a `webServer` block and a database created for the run. Automate four journeys first: create and split, settle and partially settle, edit after settlement, archive/restore/clear.
- **Implementation pattern:** One signed-in storage state. Unique names per run. The database is thrown away.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-41](RECOMMENDED_CHANGES.md#rc-41--e2e-tests-are-skipped-unclean-and-at-least-one-is-out-of-date)
- **Tests required:** This is the test work.
- **Dependencies and risks:** F-08, F-11, F-12.

### F-42 · Palettes have no size limits

**Low** · Validation · Mandatory (small)

- **Design reference:** §10.4, A-9 (at most 20 per user)
- **Files and functions:** `src/features/appearance/actions.ts:30-43`; `src/application/use-cases/appearance/palette-use-cases.ts`
- **Current behaviour:** `seeds` and `retiredSeeds` have no maximum, and there is no cap on palettes per user. The root layout loads all of a user's palettes on each page.
- **Expected behaviour:** Exactly the configured seeds, and at most 20 palettes.
- **Gap:** Missing bounds.
- **Why it matters:** A buggy client could slow every page for that user.
- **Recommended change:** Add bounds and a count check.
- **Implementation pattern:** Zod `.max()` and one `count`.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-42](RECOMMENDED_CHANGES.md#rc-42--palettes-have-no-size-limits)
- **Tests required:** 13 seeds, 13 retired seeds and a 21st palette are all refused.
- **Dependencies and risks:** None.

### F-43 · Raising the seed count above five crashes every page

**Low** · Theme engine · Optional until the count changes

- **Design reference:** C-12, §10.1, §10.11, T-9
- **Files and functions:** `src/theme/palettes/builtins.ts:17-28` (`makeSeeds`); `src/theme/config.ts:33`
- **Current behaviour:** With N ≥ 6, built-in palettes have an undefined colour and the generator throws. `getDefaultThemeCss()` runs outside the `try` in `src/app/layout.tsx:42`, so each page would fail. N = 3, 4 and 5 work.
- **Expected behaviour:** A supported count works, and an unsupported one is rejected clearly.
- **Gap:** A type cast hides a missing role.
- **Why it matters:** No effect today. It breaks the promise the configurable engine was built for.
- **Recommended change:** Derive missing roles with the existing function, and check the range at start-up.
- **Implementation pattern:** About five lines.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-43](RECOMMENDED_CHANGES.md#rc-43--raising-the-seed-count-above-five-crashes-every-page)
- **Tests required:** Build the default CSS with N = 3, 5 and 10.
- **Dependencies and risks:** None.

### F-44 · Palette editor rough edges

**Low** · Theme UI · Optional, except the hex mismatch

- **Design reference:** §10.7.9, §10.9
- **Files and functions:** `src/theme/ui/PaletteEditorPanel.tsx:212-217`, `:345`, `:374`, `:648`, `:830-838`
- **Current behaviour:** A hex typed without `#` previews one colour and saves another. The colour picker has no visible keyboard focus. The adjustment report lists token names. "Suggest arrangement" applies at once with no undo.
- **Expected behaviour:** §10.9 as written.
- **Gap:** Presentation only.
- **Why it matters:** The preview mismatch is the one that misleads.
- **Recommended change:** Use one `normalizeHex` in both paths, add a focus ring, and write the report in plain words.
- **Implementation pattern:** Small edits. The 1,115-line file does not need restructuring.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-44](RECOMMENDED_CHANGES.md#rc-44--palette-editor-rough-edges)
- **Tests required:** Unit test for `normalizeHex`.
- **Dependencies and risks:** None.

### F-45 · A few rules and helpers exist in more than one copy

**Low** · Maintainability · Mandatory (delete the dead policy); rest optional

- **Design reference:** §1.2, §4.3 ("each one sits behind exactly one domain policy function")
- **Files and functions:** `src/domain/policies/expense-policies.ts` (unused) and `src/domain/expense-edit/expense-edit-rules.ts:19`; `safeNextPath` ×2; `zodFieldErrors`, `dateStringToUtcDate`, `UUID_REGEX`, `extractClientIp` in several files
- **Current behaviour:** `canEditExpense` exists twice. The repository uses the second one and nothing imports the first.
- **Expected behaviour:** One copy per rule.
- **Gap:** Copies.
- **Why it matters:** Someone will one day edit the unused copy and believe the rule changed.
- **Recommended change:** Delete `expense-policies.ts` after confirming with a search. Move helpers only when you touch those files anyway.
- **Implementation pattern:** Deletion.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-45](RECOMMENDED_CHANGES.md#rc-45--a-few-rules-and-helpers-exist-in-more-than-one-copy)
- **Tests required:** Typecheck and the existing suite.
- **Dependencies and risks:** F-15 already merges `safeNextPath`, and F-07 removes the three lock copies.

### F-46 · Live sync polls every 4–5 seconds and some pages are not refreshed

**Low** · Performance · Optional

- **Design reference:** §1 (simplicity); not in the design (DD-06)
- **Files and functions:** `src/features/groups/ui/GroupDetailView.tsx:136`; `src/features/ledger/ui/DashboardLiveSync.tsx:44`; `src/features/expenses/actions.ts:129` (omits `/analytics`)
- **Current behaviour:** Each visible tab asks for the latest audit id every 4–5 seconds.
- **Expected behaviour:** Fresh enough for friends, without keeping the hosted database awake.
- **Gap:** None against the design.
- **Why it matters:** On a plan that pauses when idle, one forgotten open tab keeps the database running.
- **Recommended change:** Poll every 20–30 seconds, plus at once when the tab regains focus (already built).
- **Implementation pattern:** Change one number in two places. Do not add WebSockets.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-46](RECOMMENDED_CHANGES.md#rc-46--live-sync-polls-every-45-seconds-and-some-pages-are-not-refreshed)
- **Tests required:** None.
- **Dependencies and risks:** None.

### F-47 · Every member's email is sent to every other member

**Low** · Privacy · Optional

- **Design reference:** §13.10 in spirit. The design does not say who may see emails
- **Files and functions:** `src/infrastructure/groups/prisma-group-repo.ts:141`, `:177`; `src/features/groups/ui/GroupDetailView.tsx:641`, `:858`
- **Current behaviour:** Names and emails of all members, including former ones, reach the browser.
- **Expected behaviour:** A decision.
- **Gap:** Not specified.
- **Why it matters:** Low among friends. Former members also receive the list.
- **Recommended change:** Show names. Add the email only where two members share a name.
- **Implementation pattern:** Decide in the repository mapping, so the data never leaves the server.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-47](RECOMMENDED_CHANGES.md#rc-47--every-members-email-is-sent-to-every-other-member)
- **Tests required:** None beyond typecheck.
- **Dependencies and risks:** None.

### F-48 · Parallel guesses can slightly exceed the sign-in limit

**Low** · Security · Optional

- **Design reference:** FR-AUTH-7
- **Files and functions:** `src/application/use-cases/auth/sign-in-user.ts:57-80`
- **Current behaviour:** The per-email counter is checked first and increased only after a failure. Several simultaneous requests can all pass the check.
- **Expected behaviour:** The sixth failure is refused.
- **Gap:** Check and increase are separate steps.
- **Why it matters:** The per-IP limit (20) is consumed atomically first, so the extra guesses are few.
- **Recommended change:** None needed for a private app. Note it in the code.
- **Implementation pattern:** If ever needed: consume first, and reset on success.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-48](RECOMMENDED_CHANGES.md#rc-48--parallel-guesses-can-slightly-exceed-the-sign-in-limit)
- **Tests required:** None.
- **Dependencies and risks:** None.

### F-49 · Archive and delete columns have no pairing check

**Low** · Database integrity · Mandatory (free when done with F-03)

- **Design reference:** §12.13 (other tables already have this, for example `settlement_void_consistency_check`)
- **Files and functions:** `prisma/migrations/20261216130000_expense_archive/migration.sql`; `expense` table
- **Current behaviour:** `archived_at` can be set without `archived_by`, and `deleted_at` without `deleted_by`.
- **Expected behaviour:** Both or neither.
- **Gap:** Two missing CHECK constraints.
- **Why it matters:** The code always sets both. This guards against a later mistake.
- **Recommended change:** Add both in the F-03 migration. Run `prisma migrate diff` on the dev branch to see whether the hand-written SQL causes drift (not verified).
- **Implementation pattern:** Same form as the existing checks.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-49](RECOMMENDED_CHANGES.md#rc-49--archive-and-delete-columns-have-no-pairing-check)
- **Tests required:** Covered by the constraint tests in F-11.
- **Dependencies and risks:** Ship inside the F-03 migration, not as a separate one.

### F-50 · Creating an expense is not safe to retry

**Optional** · Reliability · Optional

- **Design reference:** §6.7 requires a key for settlements only
- **Files and functions:** `src/infrastructure/expenses/prisma-expense-repo.ts:86` (`createExpense`); `prisma/schema.prisma` (`Expense`)
- **Current behaviour:** A lost reply followed by a second press records the expense twice.
- **Expected behaviour:** Not required by the design.
- **Gap:** None.
- **Why it matters:** Duplicates are visible and deletable, so the harm is small once F-13 tells the user to check first.
- **Recommended change:** If it happens in practice, add a nullable `idempotency_key` and reuse the settlement approach.
- **Implementation pattern:** Same as settlements.
- **Algorithm or logic:** Same key returns the original row.
- **Code example:** [RC-50](RECOMMENDED_CHANGES.md#rc-50--creating-an-expense-is-not-safe-to-retry)
- **Tests required:** A replay returns the same id and writes one audit row.
- **Dependencies and risks:** F-13.

### F-51 · Theme details that differ from the design without hurting anyone

**Optional** · Theme engine · Optional

- **Design reference:** §9.2, §10.7.7, §10.7.8, §10.8
- **Files and functions:** `src/theme/engine/generate-theme.ts:358`, `:380`, `:391`; `eslint-rules/billo-rules.mjs`; `src/theme/engine/theme-engine.test.ts:138`
- **Current behaviour:** The default light glass has a slight yellow tint. Gradients are stronger than designed. Glass is used on forms. The colour lint rule can be bypassed by some imports and by `oklch()` or named colours. The contrast property test runs only 20 cases.
- **Expected behaviour:** As designed.
- **Gap:** Cosmetic, plus a narrow test.
- **Why it matters:** No palette failed the contrast table in a sweep of 3,000 random palettes.
- **Recommended change:** Raise the test to about 300 runs. Leave the rest unless you are already in the file.
- **Implementation pattern:** Not applicable.
- **Algorithm or logic:** Not applicable.
- **Code example:** [RC-51](RECOMMENDED_CHANGES.md#rc-51--theme-details-that-differ-from-the-design-without-hurting-anyone)
- **Tests required:** As above.
- **Dependencies and risks:** None.

---

## 7. Financial correctness

**The core is correct.** Reviewed line by line:

| Area | Result |
|---|---|
| Money type | Integer paise everywhere. No floating-point arithmetic on amounts was found in domain, server or client code |
| Equal, exact, percentage splits | Match §6.3. Remainders are deterministic and independent of input order |
| Net balances (INV-4) | Correct. Checked on every read and before and after each pipeline mutation |
| Suggestions (§6.6) | Correct greedy algorithm. Transfers always clear the balances |
| Edit after settlement (§7) | Settlements untouched, balances recalculated. Matches X1 to X6 by reading |
| Settlement cap and duplicates | Computed inside the lock from fresh balances |
| Paid versus share | Kept separate throughout (C-1) |

**The bulk features are not.** These results come from running Billo's own `computeNetBalances` on simple cases. Asha paid, the split is equal with Bharat, and a positive number means "is owed".

| # | Situation | Asha | Bharat | Right? |
|---:|---|---:|---:|---|
| 1 | Unpaid ₹1,000, then Archive all, today's code | +500 | −500 | No. Should be 0 (F-01) |
| 2 | Same, after fixing F-01 | 0 | 0 | Yes |
| 3 | ₹1,000 with ₹500 settled, Archive all, F-01 fixed alone | **−500** | **+500** | No. False debt in reverse (F-03) |
| 4 | Same, with the settlement archived too | 0 | 0 | Yes |
| 5 | ₹1,000 archived, ₹600 active, ₹800 settled, then Clear all, today's code | **+500** | **−500** | No. Paid debt returns (F-02) |
| 6 | Same, with F-01, F-02 and F-03 fixed | 0 | 0 | Yes |

**Agreed rules for the bulk features** (owner, 16 December 2026), now in the master design as §6.9:

| Action | Effect on money | Reversible | Audit |
|---|---|---|---|
| Archive all | Live expenses and live settlements leave the ledger together | Yes, Restore all | One event with net effect |
| Restore (one) | That expense returns to the ledger. Its settlements do not, so its full debt counts again. The app must show this and ask first | Yes | One event |
| Restore all | All archived expenses and settlements return | Yes | One event |
| Clear all | **Owner only. Refused until every balance is ₹0.00.** Then live expenses are soft-deleted and live settlements voided. Every net is 0 afterwards | No | One event per record, as today |

**Concurrency.** By reading, the group lock plus the version check gives the outcomes §14.3 asks for. No test proves it yet. One rare case remains: ledger *reads* run several queries without a shared snapshot, so a read during a write could see half of it. It would correct itself on the next load and is not worth changing now.

---

## 8. Security

**Good:** session cookies are HTTP-only and secure on HTTPS; reset and invitation tokens are random, hashed and single- or capped-use; each group read and write checks membership; unknown groups and forbidden groups give the same answer; raw SQL uses parameters only; logs contain no personal data; reset-link issuing fails closed when the owner is not configured.

| Issue | Finding |
|---|---|
| Stranger can register the owner's email first. Agreed fix: invite-only sign-up | F-09 |
| Raw auth route skips the per-email limit | F-14 |
| Redirect to another site after sign-in | F-15 |
| Removed member can rejoin with their own link | F-21 |
| Application runs with the database owner role | F-08 |
| Production CSP allows eval | F-40 |
| Dependency advisories | F-38 |

**Accepted for this scale:** the first `x-forwarded-for` value is trusted, which is right on Vercel and would be wrong elsewhere. Sign-in limits can overshoot slightly under parallel load (F-48).

**Authorization matrix (§13.3).** Each row was traced in code. All cells match except voiding with a former counterparty (F-06) and Clear all, which is now owner only in the design but open to all active members in the code (F-18).

---

## 9. Test coverage

**What was run**

| Check | Result |
|---|---|
| `tsc --noEmit` | Passed |
| `eslint .` | Passed |
| `vitest run` | 20 files passed, 1 skipped. **68 tests passed, 1 skipped** |
| `next build`, isolated copy with dummy settings | Passed. Lint was skipped inside that build because the copy lacked the custom rules; it was run separately |
| `pnpm audit` | Failed: 2 critical, 5 high, 5 moderate (F-38) |

**What was not run, and why**

| Check | Reason |
|---|---|
| Integration test | It targets the hosted Neon database and deletes every rate-limit row |
| Signed-in E2E and axe tests | They create permanent accounts in the same database |
| Database behaviour (locks, triggers, races) | No safe database was available. Starting a local throwaway PostgreSQL was not permitted in this session. Statements about database behaviour come from reading code and SQL |

**Answers to the specific questions**

| Question | Answer |
|---|---|
| Which rules are covered? | Splits, rounding, nets, suggestions, edit deltas, former-member rule for single expenses, settlement cap, policies, dates, analytics sums, palette engine |
| Are financial tests independent of the implementation? | Mostly. Goa Trip uses hand-calculated values, and property tests check invariants. Gaps: `pairs` is never asserted, and the percentage property returns early instead of failing when a split is rejected |
| Is concurrency tested? | No. The "single-use race" test runs on an in-memory fake |
| Is authorization tested? | The pure policies are. The database queries that feed them are not |
| Do database integration tests run? | One exists, for auth. It is skipped by default |
| Is E2E skipped? | The signed-in specs are, and CI never starts Playwright |
| Are tests isolated from production data? | No (F-08) |
| Are assertions meaningful? | In the domain, yes. Two expense use-case tests for archive and clear only check the fake's fixed answers (F-11) |

**Missing edge cases worth adding first:** archive with settlements; clear with archived items; void with a former member; a filtered bulk action; replay with a changed amount; former member at net 0 on clear; two editors on one version; two settlements that together exceed the cap.

---

## 10. Performance and maintainability

**Performance is fine for 5 to 20 people.** Each balance is recalculated from all rows, which is correct by design and fast for thousands of expenses. Do not add caching, stored balances or background jobs.

- Polling every 4 to 5 seconds is the one habit worth changing (F-46).
- Clear all writes one audit row per record in one transaction. Prisma's default limit for an interactive transaction is 5 seconds. A group with several hundred expenses on a slow connection might reach it (not measured). If so, raise `timeout` for that call.

**Maintainability is good.** Names are consistent, comments cite design sections, and types are strict.

| File | Lines | Advice |
|---|---:|---|
| `AnalyticsCharts.tsx` | 1,380 | Leave. Split by chart only if you change it |
| `ExpensesTabPanel.tsx` | 1,185 | Move the bulk-action dialog to its own file while fixing F-04 |
| `PaletteEditorPanel.tsx` | 1,115 | Leave |
| `prisma-expense-repo.ts` | about 1,010 | Shrinks by itself when F-07 and F-19 remove duplicated code |

Charts are hand-written SVG and not Recharts, as the design says. They work and save a dependency. Keep them and update the design.

---

## 11. Deployment readiness

**Not ready.** Required before friends use it:

| Item | State | Finding |
|---|---|---|
| Version control and working CI | Missing | F-12 |
| Development separated from production data | Missing | F-08 |
| Application database role without DDL rights | Missing | F-08 |
| Owner account registered before the URL is shared | To do | F-09 |
| Production build | **Works** | — |
| Migration job | Missing | F-39 |
| Encrypted backup and one restore drill | Missing | F-39 |
| Server errors logged | Missing | F-16 |
| README describes the project | Out of date ("No application code exists yet") | DD-16 |
| Automated money journey | Missing | F-41 |

---

## 12. Strengths worth preserving

Do not refactor these while fixing other things.

1. **`src/domain/money` and the split engine.** Small, pure, exact.
2. **`computeNetBalances` and `suggestSettlements`.** The single source for every balance in the app.
3. **`runFinancialMutation`.** Extend its use; do not change its order of steps.
4. **Database triggers and composite foreign keys.** They hold even if application code is wrong.
5. **Settlement creation:** cap, idempotency, duplicate check and lock, in the right order.
6. **Version checks on expense edits,** with before/after audit snapshots.
7. **Token handling** for invitations and password resets.
8. **The colour engine:** no contrast failure in 3,000 random palettes; custom values cannot inject CSS.
9. **Lint rules for layers and colours.**
10. **Dates handled as Asia/Kolkata calendar dates** from form to database.
11. **Edit preview showing who owes more or less** before saving.

---

## 13. How this review was done, and its limits

- The design, decision records, schema, all six migrations, the domain, application and infrastructure code, and all tests were read. The theme engine and the screens were reviewed separately by two assistants, and their main claims were checked against the code.
- Calculation claims were checked by running Billo's own pure functions in a scratch copy outside the project.
- **Found by reading only, not seen in a browser:** F-05, F-13, F-15 (browser part), F-33, F-35, F-37, and all of F-29.
- Contrast figures are calculated, not measured on a device.
- Environment files were checked for structure only. No secret value was printed or recorded.
- Commands run inside the project folder could only touch build caches. `tsconfig.tsbuildinfo` did change during the review; the running development server or editor is the likely cause.
