# Billo — Recommended Changes

An actionable list for a developer or coding agent. RC-01 fixes finding F-01, and so on. The full evidence is in [DESIGN_TO_CODEBASE_REVIEW.md](DESIGN_TO_CODEBASE_REVIEW.md), and the order of work is in [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md).

## Rules for whoever implements this

1. Follow the batch order. Do not start an optional item while a mandatory one is open.
2. Write the failing test first, then the fix. If a batch lands before the database test setup (batch 2), add its tests as the first task of batch 2.
3. Do not weaken a test, trigger, policy or lint rule to make a change pass.
4. Do not add libraries, tables, services, queues or caches. The only new dependencies suggested are optional development tools for component tests (RC-05).
5. Never edit a migration that has been applied. Add a new one, and try it on the development branch first.
6. Inside `prisma.$transaction`, **returning** a failure commits earlier writes. Check before writing, or `throw` to roll back.
7. Code samples show the intended shape. Names such as `loadLiveRows` stand for small local helpers to write from code that already exists in the same file.
8. Line numbers are from 16 December 2026, 10:24 IST. The folder was being edited at the time, so search by function name if they have moved.
9. Archive all, Restore all and Clear all are intentional features. Correct them. Do not remove them.

## Index

| Change | Title | Priority | Mandatory | Batch |
|---|---|---|---|---|
| [RC-01](#rc-01--archived-expenses-still-count-in-every-balance-and-analytics-figure) | Archived expenses still count in every balance and analytics figure | Critical | Yes | 3 |
| [RC-02](#rc-02--clear-all-can-bring-a-paid-debt-back-when-the-group-also-has-archived-expenses) | Clear all can bring a paid debt back when the group also has archived expenses | Critical | Yes | 1 (step 1), 3 (step 2) |
| [RC-03](#rc-03--archiving-expenses-without-their-settlements-would-reverse-the-debt) | Archiving expenses without their settlements would reverse the debt | High | Yes | 3 |
| [RC-04](#rc-04--the-bulk-dialog-describes-filtered-data-but-acts-on-the-whole-group) | The bulk dialog describes filtered data but acts on the whole group | High | Yes | 1 |
| [RC-05](#rc-05--a-friends-change-wipes-the-form-you-are-filling-in-and-replaces-the-idempotency-key) | A friend's change wipes the form you are filling in, and replaces the idempotency key | High | Yes | 1 |
| [RC-06](#rc-06--voiding-a-settlement-can-give-a-departed-member-a-new-debt) | Voiding a settlement can give a departed member a new debt | High | Yes | 4 |
| [RC-07](#rc-07--archive-and-restore-skip-the-financial-pipeline-and-leave-no-audit-trail) | Archive and restore skip the financial pipeline and leave no audit trail | High | Yes | 3 |
| [RC-08](#rc-08--local-development-and-opt-in-tests-point-at-the-production-database-branch-with-the-owner-role) | Local development and opt-in tests point at the production database branch with the owner role | High | Yes | 1 |
| [RC-09](#rc-09--whoever-registers-the-owners-email-first-gains-account-takeover-power) | Whoever registers the owner's email first gains account-takeover power | High | Yes | 5 |
| [RC-10](#rc-10--remaining-to-settle-is-wrong-whenever-a-filter-is-on) | "Remaining to settle" is wrong whenever a filter is on | High | Yes | 4 |
| [RC-11](#rc-11--the-financial-rules-are-not-tested-where-they-run) | The financial rules are not tested where they run | High | Yes | 2 |
| [RC-12](#rc-12--billo-is-not-under-version-control-so-ci-has-never-run) | Billo is not under version control, so CI has never run | High | Yes | 1 |
| [RC-13](#rc-13--network-failures-are-silent-and-the-offline-banner-makes-a-false-promise) | Network failures are silent, and the offline banner makes a false promise | High | Yes | 6 |
| [RC-14](#rc-14--the-raw-auth-route-skips-the-five-failures-per-email-limit) | The raw auth route skips the five-failures-per-email limit | Medium | Yes | 5 |
| [RC-15](#rc-15--the-next-link-after-sign-in-can-send-a-user-to-another-website) | The "next" link after sign-in can send a user to another website | Medium | Yes | 5 |
| [RC-16](#rc-16--unexpected-server-errors-disappear-without-a-log-line) | Unexpected server errors disappear without a log line | Medium | Yes | 5 |
| [RC-17](#rc-17--settlement-actions-and-three-read-actions-accept-unvalidated-input) | Settlement actions and three read actions accept unvalidated input | Medium | Yes | 5 |
| [RC-18](#rc-18--any-active-member-can-clear-the-whole-group-including-other-peoples-settlements) | Any active member can clear the whole group, including other people's settlements | Medium | Yes | 3 |
| [RC-19](#rc-19--clear-all-is-permanently-blocked-once-anyone-has-left-the-group) | Clear all is permanently blocked once anyone has left the group | Medium | Yes | 3 |
| [RC-20](#rc-20--archived-expenses-can-still-be-edited-and-deleted-through-the-server) | Archived expenses can still be edited and deleted through the server | Medium | Yes | 3 |
| [RC-21](#rc-21--a-removed-member-can-walk-back-in-with-their-own-invitation-link) | A removed member can walk back in with their own invitation link | Medium | Yes | 4 |
| [RC-22](#rc-22--a-failed-load-looks-like-all-settled-or-signs-you-out) | A failed load looks like "all settled" or signs you out | Medium | Yes | 6 |
| [RC-23](#rc-23--filters-that-are-typed-but-not-applied-change-labels-and-later-apply-themselves) | Filters that are typed but not applied change labels and later apply themselves | Medium | Yes | 6 |
| [RC-24](#rc-24--a-version-conflict-throws-away-the-edit) | A version conflict throws away the edit | Medium | Yes | 6 |
| [RC-25](#rc-25--history-and-activity-leave-out-important-changes) | History and activity leave out important changes | Medium | Yes | 6 |
| [RC-26](#rc-26--remove-leave-transfer-ownership-and-archive-group-act-on-one-click) | Remove, Leave, Transfer ownership and Archive group act on one click | Medium | Yes | 6 |
| [RC-27](#rc-27--select-all-drops-a-former-participant-and-then-saving-fails) | "Select all" drops a former participant and then saving fails | Medium | Yes | 6 |
| [RC-28](#rc-28--category-chart-hides-everything-after-the-top-five) | Category chart hides everything after the top five | Medium | Yes | 8 |
| [RC-29](#rc-29--accessibility-gaps-against-the-wcag-22-aa-target) | Accessibility gaps against the WCAG 2.2 AA target | Medium | Yes | 8 |
| [RC-30](#rc-30--pair-balances-read-as-debts-to-pay) | Pair balances read as debts to pay | Medium | Yes | 8 |
| [RC-31](#rc-31--small-required-screen-elements-are-missing) | Small required screen elements are missing | Medium | Partly | 8 |
| [RC-32](#rc-32--repeating-a-settlement-key-with-a-different-amount-reports-success-for-the-old-amount) | Repeating a settlement key with a different amount reports success for the old amount | Medium | Yes | 4 |
| [RC-33](#rc-33--some-controls-ignore-the-chosen-palette) | Some controls ignore the chosen palette | Medium | Yes | 8 |
| [RC-34](#rc-34--sticky-bars-are-too-see-through-for-reliable-contrast) | Sticky bars are too see-through for reliable contrast | Medium | Yes | 8 |
| [RC-35](#rc-35--the-saved-light-or-dark-choice-flashes-on-a-new-device) | The saved light or dark choice flashes on a new device | Medium | Yes | 8 |
| [RC-36](#rc-36--input-outlines-are-too-faint) | Input outlines are too faint | Medium | Yes | 8 |
| [RC-37](#rc-37--an-unsaved-palette-preview-stays-after-leaving-the-page) | An unsaved palette preview stays after leaving the page | Medium | Yes | 8 |
| [RC-38](#rc-38--the-dependency-audit-fails-so-ci-will-be-red-from-the-first-run) | The dependency audit fails, so CI will be red from the first run | Medium | Yes | 5 |
| [RC-39](#rc-39--no-backups-migration-job-or-runbook) | No backups, migration job or runbook | Medium | Yes | 7 |
| [RC-40](#rc-40--production-allows-inline-and-eval-scripts) | Production allows inline and eval scripts | Medium | Partly | 5 |
| [RC-41](#rc-41--e2e-tests-are-skipped-unclean-and-at-least-one-is-out-of-date) | E2E tests are skipped, unclean, and at least one is out of date | Medium | Yes | 7 |
| [RC-42](#rc-42--palettes-have-no-size-limits) | Palettes have no size limits | Low | Yes | 8 |
| [RC-43](#rc-43--raising-the-seed-count-above-five-crashes-every-page) | Raising the seed count above five crashes every page | Low | No | 9 |
| [RC-44](#rc-44--palette-editor-rough-edges) | Palette editor rough edges | Low | No | 8 (hex), 9 (rest) |
| [RC-45](#rc-45--a-few-rules-and-helpers-exist-in-more-than-one-copy) | A few rules and helpers exist in more than one copy | Low | Yes | 5 |
| [RC-46](#rc-46--live-sync-polls-every-45-seconds-and-some-pages-are-not-refreshed) | Live sync polls every 4–5 seconds and some pages are not refreshed | Low | No | 9 |
| [RC-47](#rc-47--every-members-email-is-sent-to-every-other-member) | Every member's email is sent to every other member | Low | No | 9 |
| [RC-48](#rc-48--parallel-guesses-can-slightly-exceed-the-sign-in-limit) | Parallel guesses can slightly exceed the sign-in limit | Low | No | 9 |
| [RC-49](#rc-49--archive-and-delete-columns-have-no-pairing-check) | Archive and delete columns have no pairing check | Low | Yes | 3 |
| [RC-50](#rc-50--creating-an-expense-is-not-safe-to-retry) | Creating an expense is not safe to retry | Optional | No | 9 |
| [RC-51](#rc-51--theme-details-that-differ-from-the-design-without-hurting-anyone) | Theme details that differ from the design without hurting anyone | Optional | No | 9 |

## Changes

### RC-01 · Archived expenses still count in every balance and analytics figure

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Critical | Mandatory | 3 | [F-01](DESIGN_TO_CODEBASE_REVIEW.md#f-01--archived-expenses-still-count-in-every-balance-and-analytics-figure) |

- **What to change:** Define "live" once and use it in all four loaders. Correct the dialog and toast text. Ship together with F-03, never alone.
- **Why:** The feature does the opposite of what the owner decided. Two screens show different totals for the same group, and friends can be asked to settle expenses they believe are out of play.
- **Files:** `src/infrastructure/db/financial-mutation.ts:49` (`loadLiveGroupNetsInTx`); `src/infrastructure/ledger/prisma-ledger-repo.ts:44` (`getGroupLedger`), `:181` (`getDashboardPosition`); `src/infrastructure/analytics/prisma-analytics-repo.ts:77` (`getAnalyticsReport`); copy at `src/features/expenses/ui/ExpensesTabPanel.tsx:1069`, `:1104`
- **How:** One exported `where` fragment per table. No new abstraction, no service class.
- **Logic:** live expense = not deleted AND not archived. Everything derived from `computeNetBalances` then follows with no change to the domain code.
- **Tests:** Integration: (1) expense of ₹1,000 split two ways, archive, expect no nets, suggestions, dashboard or analytics amounts; (2) restore, expect the exact earlier nets; (3) the Expenses, Balances, Dashboard and Analytics totals agree in each state.
- **Dependencies and risks:** F-03 must ship in the same release. **Data risk on release:** groups that already hold archived expenses will change balance the moment this deploys. Before deploying, list them (`SELECT DISTINCT group_id FROM expense WHERE archived_at IS NOT NULL AND deleted_at IS NULL`), press Restore all in each, deploy, then archive again.

```ts
// src/infrastructure/db/live-filters.ts  (new, about 10 lines)
import type { Prisma } from '@prisma/client';

export const LIVE_EXPENSE_WHERE = {
  deletedAt: null,
  archivedAt: null,
} satisfies Prisma.ExpenseWhereInput;

export const LIVE_SETTLEMENT_WHERE = {
  voidedAt: null,
  archivedAt: null, // column added by F-03
} satisfies Prisma.SettlementWhereInput;

// in each of the four loaders
tx.expense.findMany({ where: { groupId, ...LIVE_EXPENSE_WHERE }, /* select unchanged */ });
```

### RC-02 · Clear all can bring a paid debt back when the group also has archived expenses

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Critical | Mandatory | 1 (step 1), 3 (step 2) | [F-02](DESIGN_TO_CODEBASE_REVIEW.md#f-02--clear-all-can-bring-a-paid-debt-back-when-the-group-also-has-archived-expenses) |

- **What to change:** Step 1, today: refuse whenever any archived expense exists. Step 2, with F-01 and F-03: allow it again when active expenses exist, because archived items no longer touch the ledger. Keep refusing when *only* archived expenses remain. Keep a hard post-condition.
- **Why:** A friend is asked to pay twice. Voids are one-time by design, so recovery means re-entering each settlement by hand.
- **Files:** `src/infrastructure/expenses/prisma-expense-repo.ts:787-985` (`clearAllExpenses`), guards at `:830-861`
- **How:** Guard before any write. Post-condition by `throw`, because a returned `fail()` inside `prisma.$transaction` commits whatever was already written.
- **Logic:** nets after clearing must be the empty or all-zero map. If not, roll back.
- **Tests:** Integration: the E1/E2 case above, expecting refusal (step 1) then nets of 0 with E1 still restorable (step 2). Property test over random expenses, settlements and archive states: after a successful clear every net is 0, and after a refused clear nothing changed.
- **Dependencies and risks:** Step 1 has none. Step 2 depends on F-01 and F-03.

```ts
// Step 1: replaces the guard at :854, placed before the unsettled check
if (archivedCount > 0) {
  return { ok: false, result: fail('VALIDATION_FAILED',
    'This group has archived expenses. Restore them before clearing the group.') };
}

// Step 2: after the updateMany calls, where netsAfter is already computed (:922)
if ([...netsAfter.values()].some((net) => net !== 0)) {
  throw new Error('CLEAR_ALL_NOT_ZERO'); // rolls back; logged by F-16
}
```

### RC-03 · Archiving expenses without their settlements would reverse the debt

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| High | Mandatory | 3 | [F-03](DESIGN_TO_CODEBASE_REVIEW.md#f-03--archiving-expenses-without-their-settlements-would-reverse-the-debt) |

- **What to change:** **Decided (D1).** Archive all moves live settlements into the archive together with the expenses, and Restore all brings both back. Archiving is allowed while balances are open, so the dialog must name the open amount and say it is set aside until restored. Offer Restore all while any archived expense *or* settlement exists, since single restores can otherwise strand the settlements. **Restoring one expense** leaves its settlements archived, so a debt that was paid counts as unpaid again (§6.9, A-17). Show the balance change and ask for confirmation before doing it.
- **Why:** The most natural use of Archive all is "the trip is settled, start fresh". That exact case would create a false debt in the opposite direction.
- **Files:** `src/infrastructure/expenses/prisma-expense-repo.ts:626` (`archiveAllExpenses`), `:679`, `:735`; `prisma/schema.prisma:364` (`Settlement`); `settlement_guard()` in `prisma/migrations/20261216000000_settlements/migration.sql:50`
- **How:** Two nullable columns on `settlement` and a small change to the existing trigger. No new table and no batch entity.
- **Logic:** archive(group): set `archived_at/by` on all live expenses and all live settlements in one transaction. restoreAll(group): clear them on all archived, non-deleted, non-voided rows. Voiding an archived settlement is refused ("Restore it first").
- **Tests:** Integration: settled group, archive, nets all 0; Restore all, nets identical to before; unsettled group, archive then restore returns the original nets; raw SQL change of an archived settlement's amount is rejected; void of an archived settlement is rejected; restoring one expense from a settled archive changes the nets by exactly that expense, and the screen shows that change first.
- **Dependencies and risks:** No open decision. Rejected: leaving settlements live, because it creates debts nobody incurred; allowing archive only at ₹0.00, because it narrows the feature. Side effect to accept: while open debts are archived, a member counts as settled and may leave. Restore is then refused with `FORMER_MEMBER_AFFECTED` (F-07) until they rejoin.

```sql
ALTER TABLE "settlement"
  ADD COLUMN "archived_at" TIMESTAMPTZ(6),
  ADD COLUMN "archived_by" TEXT REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "settlement_archive_pair_check"
    CHECK (("archived_at" IS NULL) = ("archived_by" IS NULL));

CREATE OR REPLACE FUNCTION settlement_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  void_changed boolean;
  archive_changed boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'settlements cannot be deleted'; END IF;

  IF OLD.voided_at IS NOT NULL OR (
       NEW.id, NEW.group_id, NEW.from_user_id, NEW.to_user_id, NEW.amount_paise,
       NEW.settled_on, NEW.note, NEW.idempotency_key, NEW.created_by, NEW.created_at
     ) IS DISTINCT FROM (
       OLD.id, OLD.group_id, OLD.from_user_id, OLD.to_user_id, OLD.amount_paise,
       OLD.settled_on, OLD.note, OLD.idempotency_key, OLD.created_by, OLD.created_at)
  THEN RAISE EXCEPTION 'settlements are immutable except a one-time void or archive/restore'; END IF;

  void_changed := (NEW.voided_at, NEW.voided_by, NEW.void_reason)
      IS DISTINCT FROM (OLD.voided_at, OLD.voided_by, OLD.void_reason);
  archive_changed := (NEW.archived_at, NEW.archived_by)
      IS DISTINCT FROM (OLD.archived_at, OLD.archived_by);

  IF void_changed AND (NEW.voided_at IS NULL OR archive_changed OR OLD.archived_at IS NOT NULL)
  THEN RAISE EXCEPTION 'invalid void'; END IF;
  RETURN NEW;
END $$;
```

### RC-04 · The bulk dialog describes filtered data but acts on the whole group

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| High | Mandatory | 1 | [F-04](DESIGN_TO_CODEBASE_REVIEW.md#f-04--the-bulk-dialog-describes-filtered-data-but-acts-on-the-whole-group) |

- **What to change:** Build all bulk-action state from unfiltered `initialData`. Send the counts the user saw, and have the server compare them. Require the group name to be typed for Clear all. Say plainly that it cannot be undone.
- **Why:** Cleared expenses cannot be restored in the app (A-13). One misleading click wipes a group's history.
- **Files:** `src/features/expenses/ui/ExpensesTabPanel.tsx:140-142`, `:358-390`, `:500-521`, `:1050-1080`; `src/features/expenses/actions.ts:357` (`clearAllExpensesAction`)
- **How:** Compare-and-refuse, like the existing `version` check. No token or server-side draft needed.
- **Logic:** expected = {activeExpenses, liveSettlements} captured when the dialog opens. Inside the lock, if either differs, return `STALE_VERSION`.
- **Tests:** Component or E2E test: zero-match filter shows no reset banner; partial filter shows full-group counts. Integration: wrong expected count is refused and writes nothing.
- **Dependencies and risks:** None. `liveSettlementCount` replaces the `hasGroupSettlements` boolean passed from `GroupDetailView.tsx:435`.

```ts
// ExpensesTabPanel.tsx
const groupActive = initialData.expenses.length;          // never `data`
const groupArchived = initialData.archivedExpenses.length;
const canResetOrphanedSettlements =
  groupActive === 0 && groupArchived === 0 && liveSettlementCount > 0;

// clearAllExpenses, inside the lock, before any write
if (existingList.length !== input.expected.activeExpenses ||
    activeSettlements.length !== input.expected.liveSettlements) {
  return { ok: false, result: fail('STALE_VERSION',
    'This group changed while you were reading. Check the new totals and try again.') };
}
```

### RC-05 · A friend's change wipes the form you are filling in, and replaces the idempotency key

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| High | Mandatory | 1 | [F-05](DESIGN_TO_CODEBASE_REVIEW.md#f-05--a-friends-change-wipes-the-form-you-are-filling-in-and-replaces-the-idempotency-key) |

- **What to change:** Initialise once per opening.
- **Why:** Typed amounts disappear while two friends use the app together. Worse, if a settlement was saved but the reply was lost, the poll changes the key before the retry. The hard duplicate protection is then gone, leaving only the 10-minute soft check.
- **Files:** `src/features/expenses/ui/AddExpenseDialog.tsx:146-186`; `src/features/settlements/ui/SettleUpDialog.tsx:84-123`; array created per render at `src/features/groups/ui/GroupDetailView.tsx:429`; poll at `GroupDetailView.tsx:115-152`
- **How:** A `wasOpen` ref is the smallest change. Conditional mounting (`{open && <Dialog/>}`) is equally good.
- **Logic:** run the initialiser only on the closed-to-open transition. Keep `expectedVersion` as it was at opening, so INV-13 still catches concurrent edits.
- **Tests:** Component test: open, type, re-render with new member arrays, expect the same values and the same key sent on submit. This needs `jsdom` and Testing Library as dev dependencies; if the owner prefers none, cover it in Playwright with two contexts.
- **Dependencies and risks:** None.

```ts
const wasOpen = React.useRef(false);
React.useEffect(() => {
  if (!open) { wasOpen.current = false; return; }
  if (wasOpen.current) return;      // props changed while open: keep the user's input
  wasOpen.current = true;
  // ...existing initialisation, unchanged
}, [open /* existing deps stay for lint */]);
```

### RC-06 · Voiding a settlement can give a departed member a new debt

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| High | Mandatory | 4 | [F-06](DESIGN_TO_CODEBASE_REVIEW.md#f-06--voiding-a-settlement-can-give-a-departed-member-a-new-debt) |

- **What to change:** Refuse the void when either party is not ACTIVE, using the existing `FORMER_MEMBER_AFFECTED` code and wording.
- **Why:** It breaks the promise behind "you can only leave at zero", and the remaining group can never reach ₹0.00, which also blocks archiving and clearing.
- **Files:** `src/infrastructure/settlements/prisma-settlement-repo.ts:149-215` (`voidSettlement`); `src/domain/settlement/settlement-rules.ts:49` (`canVoidSettlement`)
- **How:** Pass both statuses to the existing pure policy function.
- **Logic:** A void always changes both parties' nets by the full amount, so a status check is exact. No ledger comparison needed.
- **Tests:** Policy test for a LEFT and a REMOVED counterparty. Integration test: settle, leave, void, expect refusal, unchanged nets and no audit row.
- **Dependencies and risks:** Hide the Void button for these settlements in `BalancesTabPanel.tsx`.

```ts
// prisma-settlement-repo.ts, after `existing` is loaded
const activeParties = await tx.groupMember.count({
  where: { groupId: input.groupId, status: 'ACTIVE',
           userId: { in: [existing.fromUserId, existing.toUserId] } },
});
const decision = canVoidSettlement(actor, {
  fromUserId: existing.fromUserId,
  toUserId: existing.toUserId,
  voidedAt: existing.voidedAt,
  bothPartiesActive: activeParties === 2,   // new field, checked in the policy
});
```

### RC-07 · Archive and restore skip the financial pipeline and leave no audit trail

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| High | Mandatory | 3 | [F-07](DESIGN_TO_CODEBASE_REVIEW.md#f-07--archive-and-restore-skip-the-financial-pipeline-and-leave-no-audit-trail) |

- **What to change:** Route all three through `runFinancialMutation`. Add `EXPENSES_ARCHIVED` and `EXPENSES_RESTORED`. Write one group-level event per action listing the ids.
- **Why:** After F-01 these actions move real balances. Nobody could see who did it. Friends' open screens would also not update, because live sync watches the latest audit id.
- **Files:** `src/infrastructure/expenses/prisma-expense-repo.ts:626-785` (`archiveAllExpenses`, `unarchiveExpense`, `unarchiveAllExpenses`); `src/infrastructure/db/financial-mutation.ts:16-27`; `prisma/schema.prisma:157` (`AuditAction`); `src/features/activity/ui/ActivityFeedView.tsx:41-133`
- **How:** Reuse the existing helper. Extend `FinancialAuditPayload.action` and allow `entityType: 'GROUP'`.
- **Logic:** movedNets = `computeNetBalances(rowsMoved, settlementsMoved)`. If any non-active member has a non-zero entry, refuse with `FORMER_MEMBER_AFFECTED` before writing. Use moved nets, not per-expense figures, so fully settled history can still be archived.
- **Tests:** Integration: each action writes exactly one event whose `netDelta` equals the real change; a refused action writes none; two parallel Archive all calls produce one event and one refusal; a former member and a non-member are refused.
- **Dependencies and risks:** Migration `ALTER TYPE "audit_action" ADD VALUE …` in its own migration file, because PostgreSQL cannot use a new enum value in the transaction that adds it. Pairs with F-01 and F-03. Add labels in the activity feed, and include these events in expense history.

```ts
async archiveAllExpenses(input) {
  return runFinancialMutation({
    actorUserId: input.actorUserId, groupId: input.groupId, requestId: input.requestId,
    work: async (tx) => {
      const { expenses, settlements, activeIds } = await loadLiveRows(tx, input.groupId);
      if (expenses.length === 0) {
        return { ok: false, result: fail('VALIDATION_FAILED', 'There are no active expenses to archive.') };
      }
      const moved = computeNetBalances(expenses, settlements);
      if ([...moved].some(([id, net]) => net !== 0 && !activeIds.has(id))) {
        return { ok: false, result: fail('FORMER_MEMBER_AFFECTED', FORMER_MEMBER_ARCHIVE_MESSAGE) };
      }
      const mark = { archivedAt: input.now, archivedBy: input.actorUserId };
      const expenseIds = expenses.map((e) => e.id);
      const settlementIds = settlements.map((s) => s.id);
      await tx.expense.updateMany({ where: { id: { in: expenseIds } }, data: { ...mark, version: { increment: 1 } } });
      await tx.settlement.updateMany({ where: { id: { in: settlementIds } }, data: mark });
      return {
        ok: true, data: { archivedCount: expenseIds.length },
        audit: { action: 'EXPENSES_ARCHIVED', entityType: 'GROUP', entityId: input.groupId,
                 before: null, after: { expenseIds, settlementIds } },
      };
    },
  });
}
```

### RC-08 · Local development and opt-in tests point at the production database branch with the owner role

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| High | Mandatory | 1 | [F-08](DESIGN_TO_CODEBASE_REVIEW.md#f-08--local-development-and-opt-in-tests-point-at-the-production-database-branch-with-the-owner-role) |

- **What to change:** (1) Create a Neon `dev` branch and point `.env` and `.env.local` at it. (2) Make database tests read `TEST_DATABASE_URL` only and refuse to start without it. (3) Delete only the rows a test created. (4) Before real use, create an application role without DDL rights, as §12.13 describes.
- **Why:** `prisma migrate dev` offers to reset the database when it detects drift. One accepted prompt on this setup erases real expenses.
- **Files:** `.neon` (`"branch": "production"`); `.env` and `.env.local` (values not shown); `tests/integration/auth-neon.test.ts` (`afterAll`); `tests/e2e/auth-flow.spec.ts`, `tests/e2e/responsive-axe.spec.ts`
- **How:** Configuration and a three-line guard.
- **Tests:** Running the integration suite with only `DATABASE_URL` set must fail at once.
- **Dependencies and risks:** The owner changes the environment files. The review did not touch them. If no friend has used this database yet, this is a five-minute fix now and a risky one later.

```ts
// tests/integration/setup.ts
const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error('Set TEST_DATABASE_URL. Tests never use DATABASE_URL.');
if (/neon\.tech/.test(url)) throw new Error('Integration tests run on a local or CI PostgreSQL only.');
process.env.DATABASE_URL = url;   // set before the prisma module is imported
```

### RC-09 · Whoever registers the owner's email first gains account-takeover power

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| High | Mandatory | 5 | [F-09](DESIGN_TO_CODEBASE_REVIEW.md#f-09--whoever-registers-the-owners-email-first-gains-account-takeover-power) |

- **What to change:** **Decided (D2): sign-up becomes invite-only.** Also required: the owner registers **first**, then sets `BILLO_OWNER_EMAIL`, then the URL is shared.
- **Why:** If the variable is set before the owner registers, an outsider who guesses the address can reset every friend's password.
- **Files:** `src/domain/policies/is-owner-email.ts:7`; `src/application/use-cases/auth/issue-password-reset-link.ts:60`; `src/domain/policies/can-register.ts:15`; `src/composition/auth.ts:96`
- **How:** The sign-up use case looks up the token and passes a boolean to the pure policy.
- **Logic:** allow if a valid, unexpired invitation token is presented, or if no user exists yet (first-run bootstrap).
- **Tests:** Policy table test. Use-case tests for a valid, expired, revoked and missing token. E2E for sign-up from an invitation.
- **Dependencies and risks:** F-14 must land first, or the raw auth route bypasses the rule. DR-010 records this and supersedes DR-001.

```ts
export function canRegister(input: {
  hasValidInvitation: boolean;
  isFirstUser: boolean;
}): CanRegisterDecision {
  if (input.hasValidInvitation || input.isFirstUser) return { allowed: true };
  return { allowed: false, code: 'FORBIDDEN',
    reason: 'Billo is invite-only. Ask a friend for an invitation link.' };
}
// register-user.ts: derive the token from the `/invite/<token>` next path, hash it,
// call invitationRepo.findByTokenHash, then validate with deriveInvitationState.
```

### RC-10 · "Remaining to settle" is wrong whenever a filter is on

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| High | Mandatory | 4 | [F-10](DESIGN_TO_CODEBASE_REVIEW.md#f-10--remaining-to-settle-is-wrong-whenever-a-filter-is-on) |

- **What to change:** Compute it from unfiltered live rows, limited only by group. Label it "Outstanding now (all time)".
- **Why:** It is a money figure that people act on, and it contradicts the Balances tab.
- **Files:** `src/domain/analytics/analytics.ts:582-609` (`computePureAnalytics`); text in `src/features/analytics/ui/AnalyticsView.tsx:641-643`
- **How:** Pass the unfiltered arrays to the same loop. They are already loaded.
- **Logic:** for each selected group: `computeLedger(members, allExpenses, allSettlements)`; sum the suggestions.
- **Tests:** Property test: for any date, category, member or amount filter, the figure equals the sum of ledger suggestions for the same groups. Example test with a debt from last month under "This month".
- **Dependencies and risks:** Uses the live filter from F-01. The settlement pie mixes a filtered "settled" total with this all-time figure, so label both or drop the remaining slice.

```ts
const inGroup = (g: string | undefined) => !criteria.groupId || g === criteria.groupId;
const ledgerExpenses = params.expenses.filter((e) => inGroup(e.groupId));
const ledgerSettlements = params.settlements.filter((s) => inGroup(s.groupId));
// then build expensesByGroup / settlementsByGroup from these instead of `filtered`
```

### RC-11 · The financial rules are not tested where they run

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| High | Mandatory | 2 | [F-11](DESIGN_TO_CODEBASE_REVIEW.md#f-11--the-financial-rules-are-not-tested-where-they-run) |

- **What to change:** Add a small integration suite against real PostgreSQL in CI. Start with the paths in this review, not with full coverage.
- **Why:** F-01, F-02, F-06 and F-07 all passed a green test run. The next one will too.
- **Files:** `src/infrastructure/**/*.ts` (no tests except `db/aggregate.test.ts`); `src/application/use-cases/expenses/expense-use-cases.test.ts:30-110`, `:205-245`; `src/application/use-cases/groups/groups-and-invitations.test.ts`; `tests/integration/auth-neon.test.ts`
- **How:** A PostgreSQL service container in GitHub Actions, `prisma migrate deploy` once, and fresh users and groups per test. No mocks, no test framework beyond Vitest.
- **Tests:** This is the test work. Minimum first set: authorization matrix, two-editor version race, two-settlement cap race, idempotent replay, single-use invitation race, audit row count, each trigger and CHECK, and every case listed under F-01 to F-07. Also strengthen `compute-ledger.test.ts`: assert `pairs`, and make the percentage property fail instead of returning early when the split is rejected.
- **Dependencies and risks:** F-12 (CI must run) and F-08 (safe target). Keep the fake-based tests for use-case wiring, but rename those that claim to prove a rule.

```ts
it('cannot void a settlement with a member who left', async () => {
  const { groupId, asha, bharat } = await seedSettledPair();      // expense 1000, settlement 500
  await groups.leaveGroup({ groupId, actorUserId: bharat, requestId: id(), now });
  const res = await settlements.voidSettlement({ groupId, actorUserId: asha, /* … */ });
  expect(res).toMatchObject({ ok: false, code: 'FORMER_MEMBER_AFFECTED' });
  expect(await netsOf(groupId)).toEqual({});                      // nothing moved
});

it('two parallel settlements cannot exceed the cap', async () => {
  const results = await Promise.all([pay(30000), pay(30000)]);    // cap is 50000
  expect(results.filter((r) => r.ok)).toHaveLength(1);
});
```

### RC-12 · Billo is not under version control, so CI has never run

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| High | Mandatory | 1 | [F-12](DESIGN_TO_CODEBASE_REVIEW.md#f-12--billo-is-not-under-version-control-so-ci-has-never-run) |

- **What to change:** `git init`, confirm `.env` and `.env.local` are ignored (they are, in `.gitignore`), make a first commit, push to a **private** repository, and protect `main` with the CI job.
- **Why:** No undo, no history and no gate. Several AI tools edit this folder, so a bad overwrite is currently permanent.
- **Files:** Project root (no `.git`); `.github/workflows/ci.yml`
- **How:** Not applicable.
- **Tests:** CI passes on the first push. Expect the audit step to fail until F-38 is handled.
- **Dependencies and risks:** None. Do this first.

```bash
git init -b main
git status --short | grep -E '\.env($|\.local)' && echo "STOP: env file would be committed"
git add . && git commit -m "Baseline before review fixes"
gh repo create billo --private --source . --push
```

### RC-13 · Network failures are silent, and the offline banner makes a false promise

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| High | Mandatory | 6 | [F-13](DESIGN_TO_CODEBASE_REVIEW.md#f-13--network-failures-are-silent-and-the-offline-banner-makes-a-false-promise) |

- **What to change:** One helper that turns a thrown action into a normal error result, and one shared `useIsOnline()` hook.
- **Why:** The natural reaction to silence is to press Save again. Creating an expense has no idempotency key, so the second press can record it twice.
- **Files:** `src/components/OfflineBanner.tsx:35`; `src/features/expenses/ui/AddExpenseDialog.tsx:303-355`; `src/features/settlements/ui/SettleUpDialog.tsx:150-183`; `ExpensesTabPanel.tsx` (restore handlers near `:950-1030`, bulk handler near `:1088`); `GroupDetailView.tsx:182-328`
- **How:** Wrap calls; keep the existing `res.ok` handling.
- **Tests:** Component or E2E test with the network blocked: message appears, buttons recover, and the Save button is disabled when offline.
- **Dependencies and risks:** Do F-05 first, or retrying a settlement may use a new key. See F-50 for making expense creation retry-safe.

```ts
// src/features/shared/call-action.ts
export async function callAction<T>(
  run: () => Promise<ActionResult<T>>,
  message = 'We could not confirm this was saved. Check the list before trying again.',
): Promise<ActionResult<T>> {
  try { return await run(); } catch { return fail('INTERNAL', message); }
}
// settlements are safe to retry with the same key:
await callAction(() => createSettlementAction(payload), 'Not saved. Try again.');
```

### RC-14 · The raw auth route skips the five-failures-per-email limit

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 5 | [F-14](DESIGN_TO_CODEBASE_REVIEW.md#f-14--the-raw-auth-route-skips-the-five-failures-per-email-limit) |

- **What to change:** Close the route to everything the app does not use.
- **Why:** An attacker can try one friend's password from several addresses without the per-email stop.
- **Files:** `src/app/api/auth/[...all]/route.ts`; `src/composition/auth.ts:96-118` (`handleAuthPost`); `src/infrastructure/auth/better-auth.ts:37-52`
- **How:** Allow-list, not deny-list, so future Better Auth endpoints stay closed by default.
- **Tests:** POST to `/sign-in/email` and `/sign-up/email` returns 404. Sign in, sign out, reset and "sign out everywhere" still work through the UI.
- **Dependencies and risks:** Needed before F-09's invite-only rule. Adjust if a browser auth client is ever added.

```ts
const ALLOWED_AUTH_POSTS = new Set(['/api/auth/sign-out']);

export async function handleAuthPost(request: Request): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (!ALLOWED_AUTH_POSTS.has(pathname)) return new Response(null, { status: 404 });
  return nextAuthHandlers.POST(request);
}
```

### RC-15 · The "next" link after sign-in can send a user to another website

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 5 | [F-15](DESIGN_TO_CODEBASE_REVIEW.md#f-15--the-next-link-after-sign-in-can-send-a-user-to-another-website) |

- **What to change:** One shared function that parses the value and compares the origin.
- **Why:** A crafted link shows the real Billo sign-in page, then lands the friend on a copy that asks for the password "again".
- **Files:** `src/features/auth/ui/SignInForm.tsx:22`; `src/features/auth/ui/SignUpForm.tsx:23` (two copies of `safeNextPath`)
- **How:** Parse, do not pattern-match. A security rule should have one copy.
- **Logic:** resolve against a dummy origin; accept only if the origin is unchanged.
- **Tests:** Table test: `//x`, `/\x`, `/<tab>/x`, `https://x`, an array, `undefined`, and a valid `/invite/abc`.
- **Dependencies and risks:** Use it in `sign-in/page.tsx` too, so a signed-in visitor with a valid `next` is sent there.

```ts
// src/domain/auth/safe-next-path.ts
const BASE = 'http://billo.invalid';
export function safeNextPath(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.startsWith('/')) return '/dashboard';
  try {
    const url = new URL(raw, BASE);
    return url.origin === BASE ? url.pathname + url.search : '/dashboard';
  } catch { return '/dashboard'; }
}
```

### RC-16 · Unexpected server errors disappear without a log line

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 5 | [F-16](DESIGN_TO_CODEBASE_REVIEW.md#f-16--unexpected-server-errors-disappear-without-a-log-line) |

- **What to change:** One helper used in every catch.
- **Why:** The first production bug would be impossible to diagnose.
- **Files:** 33 bare `catch {` blocks, for example `src/features/expenses/actions.ts:164-375` (9), `src/features/groups/actions.ts:46-269` (11), `src/features/appearance/actions.ts:70-178` (5), `src/features/auth/actions.ts:82-131` (4), `src/features/ledger/actions.ts:19,29`, `src/features/activity/actions.ts:53`, `src/features/analytics/actions.ts:51`
- **How:** Log the error class and Prisma code only. Prisma messages can contain field values, which §13.10 forbids in logs.
- **Tests:** One test that a throwing use case logs once and returns the reference. One lint rule or grep in CI that no bare `catch {` remains in `features/*/actions.ts`.
- **Dependencies and risks:** None.

```ts
// src/features/shared/internal-failure.ts
export function internalFailure(action: string, err: unknown, message: string) {
  const requestId = crypto.randomUUID();
  const name = err instanceof Error ? err.name : 'Unknown';
  const code = (err as { code?: unknown })?.code;
  logger.error({ requestId, action, outcome: 'error',
    errorCode: typeof code === 'string' ? `${name}:${code}` : name });
  return fail('INTERNAL', `${message} (ref ${requestId.slice(0, 8)})`);
}
```

### RC-17 · Settlement actions and three read actions accept unvalidated input

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 5 | [F-17](DESIGN_TO_CODEBASE_REVIEW.md#f-17--settlement-actions-and-three-read-actions-accept-unvalidated-input) |

- **What to change:** Add `src/features/settlements/schemas.ts`, use it like the expense schemas, and wrap both actions.
- **Why:** The money-moving action is the least defended one. Domain and database checks still hold, so this is a robustness gap and not a way to corrupt balances.
- **Files:** `src/features/settlements/actions.ts:27-84`; `getAnalyticsReportAction` (`src/features/analytics/actions.ts`), `listActivityFeedAction` (`src/features/activity/actions.ts`), `getExpenseHistoryAction` (`src/features/expenses/actions.ts`)
- **How:** Copy the existing expense action shape.
- **Tests:** Each malformed field returns `VALIDATION_FAILED` and never throws.
- **Dependencies and risks:** None.

```ts
export const createSettlementSchema = z.object({
  groupId: z.string().uuid(),
  fromUserId: z.string().min(1).max(64),
  toUserId: z.string().min(1).max(64),
  amountText: z.string().trim().min(1).max(16),
  settledOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().trim().max(140).optional(),
  idempotencyKey: z.string().uuid(),
  confirmDuplicate: z.boolean().optional(),
});
// and on every array: z.array(...).max(50), which also limits exposure to GHSA-mrhx-c7xc-m3w5
```

### RC-18 · Any active member can clear the whole group, including other people's settlements

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 3 | [F-18](DESIGN_TO_CODEBASE_REVIEW.md#f-18--any-active-member-can-clear-the-whole-group-including-other-peoples-settlements) |

- **What to change:** **Decided (D3): owner only,** for Clear all and for resetting leftover settlements. Archive all, Restore all and single restore stay open to every active member, because they are reversible. Enforce it in `canClearGroup` on the server and hide the button for everyone else.
- **Why:** The settled-first guard removes most of the money risk. What remains is one member erasing the visible history for everyone.
- **Files:** `src/infrastructure/expenses/prisma-expense-repo.ts:803-807` (uses `canEditExpense`)
- **How:** A pure policy next to `canArchiveGroup`, like every other rule.
- **Logic:** allow if ACTIVE and role is OWNER.
- **Tests:** Policy table plus one integration test for a member and an owner, and one for resetting leftover settlements as a member (refused).
- **Dependencies and risks:** None. Combine with the typed confirmation from F-04.

```ts
export function canClearGroup(actor: MembershipSnapshot | null | undefined): PolicyDecision {
  const check = requireActiveMember(actor);
  if (!check.allowed) return check;
  return check.membership.role === 'OWNER'
    ? { allowed: true }
    : { allowed: false, code: 'FORBIDDEN', message: 'Only the group owner can clear this group.' };
}
```

### RC-19 · Clear all is permanently blocked once anyone has left the group

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 3 | [F-19](DESIGN_TO_CODEBASE_REVIEW.md#f-19--clear-all-is-permanently-blocked-once-anyone-has-left-the-group) |

- **What to change:** Replace both loops with one check on `netsBefore`.
- **Why:** One departed friend makes the feature unusable forever in that group.
- **Files:** `src/infrastructure/expenses/prisma-expense-repo.ts:863-896`
- **How:** Less code than today.
- **Logic:** After a clear every net is 0, so a former member is affected exactly when their net before is not 0.
- **Tests:** Former member at net 0: clear succeeds. Former member with a non-zero net (possible with leftover settlements): refused.
- **Dependencies and risks:** Correct only once F-01 is in, because archived rows must not be in `netsBefore`.

```ts
const formerAffected = members.find(
  (m) => m.status !== 'ACTIVE' && (netsBefore.get(m.userId) ?? 0) !== 0,
);
if (formerAffected) {
  return { ok: false, result: fail('FORMER_MEMBER_AFFECTED',
    `${formerAffected.user.name} has left with an open balance, so this group cannot be cleared.`) };
}
```

### RC-20 · Archived expenses can still be edited and deleted through the server

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 3 | [F-20](DESIGN_TO_CODEBASE_REVIEW.md#f-20--archived-expenses-can-still-be-edited-and-deleted-through-the-server) |

- **What to change:** Refuse with a clear message.
- **Why:** A stale tab could change or delete something the group agreed to set aside. It would then come back different on Restore all.
- **Files:** `src/infrastructure/expenses/prisma-expense-repo.ts:167` (`updateExpense`), `:331` (`deleteExpense`)
- **How:** One more guard next to the `deletedAt` check in both functions.
- **Tests:** Integration: update and delete of an archived expense are refused, with no audit row.
- **Dependencies and risks:** F-07 bumps `version` on archive, so a stale tab is also caught by INV-13.

```ts
if (existing.archivedAt !== null) {
  return { ok: false, result: fail('STALE_VERSION',
    'This expense was archived. Restore it before making changes.') };
}
```

### RC-21 · A removed member can walk back in with their own invitation link

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 4 | [F-21](DESIGN_TO_CODEBASE_REVIEW.md#f-21--a-removed-member-can-walk-back-in-with-their-own-invitation-link) |

- **What to change:** Revoke the departing member's open invitations in the same transaction.
- **Why:** The owner removes someone, and that person rejoins in one click.
- **Files:** `src/infrastructure/groups/prisma-group-repo.ts:414` (`leaveGroup`), `:469` (`removeMember`); `src/infrastructure/groups/prisma-invitation-repo.ts:199` (`acceptInvitation`)
- **How:** One `updateMany` in both functions.
- **Tests:** Create a 5-use link, remove the creator, accept as that user, expect `INVITATION_INVALID`.
- **Dependencies and risks:** A removed member could still use a link created by somebody else. Accept this and document it, since A-12 allows rejoining by invitation.

```ts
await tx.invitation.updateMany({
  where: { groupId: input.groupId, createdBy: targetUserId, revokedAt: null },
  data: { revokedAt: input.now, revokedBy: input.actorUserId },
});
```

### RC-22 · A failed load looks like "all settled" or signs you out

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 6 | [F-22](DESIGN_TO_CODEBASE_REVIEW.md#f-22--a-failed-load-looks-like-all-settled-or-signs-you-out) |

- **What to change:** Throw on unexpected failures so Next.js shows `error.tsx`. Redirect only on `UNAUTHENTICATED`.
- **Why:** Showing ₹0.00 when the truth is unknown is the worst way for a money app to fail.
- **Files:** `src/app/(app)/dashboard/page.tsx:48-58`; `src/app/(app)/groups/page.tsx:10-12`; `src/app/(app)/groups/[groupId]/page.tsx`; analytics and activity pages; `src/features/ledger/ui/BalancesTabPanel.tsx:129`
- **How:** Use the framework's error boundary.
- **Tests:** Page-level test or E2E with a failing use case: the error screen appears, and no ₹0.00.
- **Dependencies and risks:** Confirm `src/app/(app)/error.tsx` has a retry button.

```ts
if (!positionRes.ok) {
  if (positionRes.code === 'UNAUTHENTICATED') redirect('/sign-in');
  throw new Error(`dashboard-load:${positionRes.code}`);
}
```

### RC-23 · Filters that are typed but not applied change labels and later apply themselves

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 6 | [F-23](DESIGN_TO_CODEBASE_REVIEW.md#f-23--filters-that-are-typed-but-not-applied-change-labels-and-later-apply-themselves) |

- **What to change:** Keep a separate `appliedFilters`, set only when results arrive.
- **Why:** A total with the wrong label is misread as fact.
- **Files:** `src/features/expenses/ui/ExpensesTabPanel.tsx:138`, `:144-148`, `:176-184`, `:270`
- **How:** One extra `useState`.
- **Tests:** Component test: type without applying, then refresh; label and rows stay unfiltered.
- **Dependencies and risks:** Same file as F-04. Do them together if convenient.

```ts
const [applied, setApplied] = React.useState(EMPTY_FILTERS);
const hasActiveFilters = Object.values(applied).some(Boolean);
// in applyFilters, after success:  setApplied(f); setData(res.data);
// the refresh effect re-runs applyFilters(applied), not the draft fields
```

### RC-24 · A version conflict throws away the edit

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 6 | [F-24](DESIGN_TO_CODEBASE_REVIEW.md#f-24--a-version-conflict-throws-away-the-edit) |

- **What to change:** Keep the dialog open, refresh the list behind it, show the message, and offer "Load latest version".
- **Why:** The person who loses the race has to retype everything.
- **Files:** `src/features/expenses/ui/AddExpenseDialog.tsx:317-322`
- **How:** An inline alert with one button. No merge tool.
- **Tests:** Two contexts edit the same expense: the second sees the message and still sees their text.
- **Dependencies and risks:** F-05, so that the refresh does not reset the form.

```tsx
if (res.code === 'STALE_VERSION') {
  setConflict(true);            // keeps fields as typed, disables Save
  onStaleReload?.(res.message); // refreshes data, does not close
  return;
}
```

### RC-25 · History and activity leave out important changes

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 6 | [F-25](DESIGN_TO_CODEBASE_REVIEW.md#f-25--history-and-activity-leave-out-important-changes) |

- **What to change:** Render the missing fields. Say "Showing the latest 60" or add a cursor. Give archived items a history link.
- **Why:** "Who changed my share?" is the question the history exists to answer.
- **Files:** `src/features/expenses/ui/ExpenseHistoryDialog.tsx:144-172`; `src/infrastructure/activity/prisma-activity-repo.ts:49`; `src/infrastructure/groups/prisma-group-repo.ts:163`
- **How:** Extend the existing list of comparisons.
- **Logic:** share diff: for the union of user ids, show those whose `sharePaise` differs or is missing on one side.
- **Tests:** Component test with a share-only edit and a participant removal.
- **Dependencies and risks:** F-07 adds archive and restore entries.

```ts
const ids = new Set([...before.splits, ...after.splits].map((s) => s.userId));
const changed = [...ids].flatMap((id) => {
  const a = before.splits.find((s) => s.userId === id)?.sharePaise ?? null;
  const b = after.splits.find((s) => s.userId === id)?.sharePaise ?? null;
  return a === b ? [] : [{ id, a, b }];
});
```

### RC-26 · Remove, Leave, Transfer ownership and Archive group act on one click

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 6 | [F-26](DESIGN_TO_CODEBASE_REVIEW.md#f-26--remove-leave-transfer-ownership-and-archive-group-act-on-one-click) |

- **What to change:** One small `ConfirmDialog` used in four places.
- **Why:** A mis-tap on a phone hands over ownership. The former owner cannot take it back.
- **Files:** `src/features/groups/ui/GroupDetailView.tsx:657`, `:710`, `:871`, `:907`
- **How:** Reuse the MUI dialog style already in the app.
- **Tests:** E2E or component: Cancel performs no call.
- **Dependencies and risks:** None.

```tsx
<ConfirmDialog open={pending !== null} title={pending?.title} body={pending?.body}
  confirmLabel={pending?.label} onConfirm={() => void pending?.run()} onClose={() => setPending(null)} />
```

### RC-27 · "Select all" drops a former participant and then saving fails

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 6 | [F-27](DESIGN_TO_CODEBASE_REVIEW.md#f-27--select-all-drops-a-former-participant-and-then-saving-fails) |

- **What to change:** Keep former participants that are already selected.
- **Why:** The edit can only be abandoned. The server protects the data, so there is no money risk.
- **Files:** `src/features/expenses/ui/AddExpenseDialog.tsx:514`, `:568-572`
- **How:** One line.
- **Logic:** new selection = active ids ∪ (current selection ∩ former ids).
- **Tests:** Component test with one former participant.
- **Dependencies and risks:** None.

```ts
setSelectedIds((cur) => [
  ...activeMembers.map((m) => m.userId),
  ...cur.filter((id) => !activeSet.has(id)),
]);
```

### RC-28 · Category chart hides everything after the top five

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 8 | [F-28](DESIGN_TO_CODEBASE_REVIEW.md#f-28--category-chart-hides-everything-after-the-top-five) |

- **What to change:** Group the rest into "Other", list all rows in the table view, and replace the internal label.
- **Why:** Percentages that do not reach 100% make the whole page look wrong.
- **Files:** `src/features/analytics/ui/AnalyticsCharts.tsx:501`, `:52`, `:1223`
- **How:** Aggregate in the pure domain function, not in the SVG.
- **Logic:** top five, plus Other = total − Σ top five.
- **Tests:** Unit test: rows always sum to total spending for 1, 5, 6 and 12 categories.
- **Dependencies and risks:** The app already has a category named "Other", so the rollup needs a different label.

```ts
const top = categories.slice(0, 5);
const rest = categories.slice(5).reduce((sum, c) => sum + c.amountPaise, 0);
const rows = rest > 0 ? [...top, { key: 'OTHER_ROLLUP', label: 'Other categories', amountPaise: rest }] : top;
```

### RC-29 · Accessibility gaps against the WCAG 2.2 AA target

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 8 | [F-29](DESIGN_TO_CODEBASE_REVIEW.md#f-29--accessibility-gaps-against-the-wcag-22-aa-target) |

- **What to change:** Attribute-level fixes, listed in the code column.
- **Why:** A screen-reader user cannot tell whose share they are entering.
- **Files:** `AddExpenseDialog.tsx:485`, `:591`, `:612`; `AppShell.tsx:211`, `:447`; `GroupDetailView.tsx` tabs; `AnalyticsCharts.tsx`; small targets at `AddExpenseDialog.tsx:491`, `:515`, `BalancesTabPanel.tsx` Void button
- **How:** MUI `slotProps.htmlInput`.
- **Tests:** Enable the signed-in axe test (F-41) and assert the share inputs by accessible name.
- **Dependencies and risks:** F-41 for automated proof.

```tsx
slotProps={{ htmlInput: { inputMode: 'decimal', 'aria-label': `Share in rupees for ${m.name}` } }}
<Chip aria-pressed={selected} … />
<BottomNavigationAction aria-current={active ? 'page' : undefined} … />
```

### RC-30 · Pair balances read as debts to pay

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 8 | [F-30](DESIGN_TO_CODEBASE_REVIEW.md#f-30--pair-balances-read-as-debts-to-pay) |

- **What to change:** "Between Asha and Bharat: net ₹X in Asha's favour, including settlements. To settle, use Suggested payments." Label removed members as former.
- **Why:** Someone pays the pair figure and the suggestion.
- **Files:** `src/features/ledger/ui/BalancesTabPanel.tsx` ("Direct history between members", about `:524-575`)
- **How:** Copy change.
- **Tests:** None beyond existing.
- **Dependencies and risks:** Record OD-5a first (DD-11).

```tsx
<>Between {p.debtorName} and {p.creditorName}: {formatINR(p.amountPaise)} in {p.creditorName}&apos;s favour</>
```

### RC-31 · Small required screen elements are missing

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | FR-BAL-3 mandatory; the rest optional | 8 | [F-31](DESIGN_TO_CODEBASE_REVIEW.md#f-31--small-required-screen-elements-are-missing) |

- **What to change:** Build FR-BAL-3 and net per group. For the rest, either build them or strike them from §9 (decision D5). I would strike the side panel and the in-group Activity tab, since the global feed filters by group.
- **Why:** Limited. The information is reachable elsewhere.
- **Files:** `src/features/ledger/ui/BalancesTabPanel.tsx`; `src/features/groups/ui/GroupsListView.tsx`; `src/app/(app)/dashboard/page.tsx`; `src/components/AppShell.tsx:381`
- **How:** Use figures already computed. No new queries for FR-BAL-3.
- **Logic:** total owed = Σ positive nets; total owing = |Σ negative nets|. Equal by INV-4.
- **Tests:** The Goa Trip fixture shows ₹1,916.67 for both totals.
- **Dependencies and risks:** D5.

```ts
const totalOwed = ledger.members.reduce((sum, m) => sum + Math.max(m.netPaise, 0), 0);
```

### RC-32 · Repeating a settlement key with a different amount reports success for the old amount

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 4 | [F-32](DESIGN_TO_CODEBASE_REVIEW.md#f-32--repeating-a-settlement-key-with-a-different-amount-reports-success-for-the-old-amount) |

- **What to change:** Compare payer, payee, amount and date. If they differ, refuse and state what was recorded.
- **Why:** After a lost reply, someone lowers the amount and presses Save. They believe the new amount was recorded. It was not.
- **Files:** `src/infrastructure/settlements/prisma-settlement-repo.ts:35-50`
- **How:** Select four more columns in the existing lookup.
- **Logic:** same key and same payload: return the original. Same key and different payload: `VALIDATION_FAILED`.
- **Tests:** Integration: identical replay returns the same id with no new audit row; changed amount is refused.
- **Dependencies and risks:** None.

```ts
const same = existing.fromUserId === input.fromUserId && existing.toUserId === input.toUserId
  && existing.amountPaise === input.amountPaise && toDateString(existing.settledOn) === input.settledOn;
if (!same) {
  return { ok: false, result: fail('VALIDATION_FAILED',
    `${formatINR(existing.amountPaise)} was already recorded from this form. Close it and check the history.`) };
}
```

### RC-33 · Some controls ignore the chosen palette

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 8 | [F-33](DESIGN_TO_CODEBASE_REVIEW.md#f-33--some-controls-ignore-the-chosen-palette) |

- **What to change:** Emit aliases for the MUI slots in the same style block.
- **Why:** This is the most visible theme defect. A user who picks another palette still sees the default colour on the checkboxes of the main form.
- **Files:** `src/theme/mui/theme.ts:60-137`; `src/theme/palettes/static-billo.ts`; `src/theme/tokens/css-vars.ts:31` (`tokensToCssText`)
- **How:** Extend the existing generator. Do not rebuild the MUI theme per palette.
- **Logic:** for each scheme, map primary, secondary, error, warning, info, success, text, divider and background to the generated tokens.
- **Tests:** Unit: the CSS for a non-default palette contains its own primary in `--mui-palette-primary-main`. One browser check that a checkbox computes to that colour.
- **Dependencies and risks:** Relies on unlayered styles overriding `@layer mui`. That follows from CSS rules but was not tested in a browser, so check it first.

```ts
const muiSlots = (t: ThemeTokens): Record<string, string> => ({
  '--mui-palette-primary-main': t.color.primary.main,
  '--mui-palette-primary-contrastText': t.color.primary.on,
  '--mui-palette-error-main': t.color.status.error.main,
  '--mui-palette-text-primary': t.color.text.primary,
  '--mui-palette-text-secondary': t.color.text.secondary,
  '--mui-palette-divider': t.color.border.subtle,
  '--mui-palette-background-paper': t.color.surface.raised,
  // also the *-mainChannel values ("r g b") that MUI uses for hover fills
});
```

### RC-34 · Sticky bars are too see-through for reliable contrast

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 8 | [F-34](DESIGN_TO_CODEBASE_REVIEW.md#f-34--sticky-bars-are-too-see-through-for-reliable-contrast) |

- **What to change:** Keep the card token. Give the two bars a 90% fill.
- **Why:** This is the main navigation on phones.
- **Files:** `src/theme/engine/generate-theme.ts:392` (`glassAlpha` 0.54 light, 0.48 dark); `src/components/AppShell.tsx:326` and the bottom navigation near `:430`
- **How:** `color-mix` on an existing token.
- **Logic:** Measured minimum at 90%: 4.99:1 light, 8.56:1 dark, across the built-in palettes.
- **Tests:** Add "bar fill over text.primary and primary.main" to the contrast test.
- **Dependencies and risks:** None.

```ts
bgcolor: `color-mix(in srgb, ${billoVars.color.surface.base} 90%, transparent)`,
```

### RC-35 · The saved light or dark choice flashes on a new device

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 8 | [F-35](DESIGN_TO_CODEBASE_REVIEW.md#f-35--the-saved-light-or-dark-choice-flashes-on-a-new-device) |

- **What to change:** Seed the stored mode before MUI's script runs.
- **Why:** A white flash for dark-mode users on each new device.
- **Files:** `src/app/layout.tsx:48-72`; `src/components/AppShell.tsx:60-65`; `src/app/(app)/layout.tsx:23`
- **How:** A one-line inline script whose value comes from a fixed set, so nothing user-typed is injected.
- **Tests:** Playwright: empty storage, system light, saved DARK, assert `data-billo-scheme="dark"` on the first screenshot.
- **Dependencies and risks:** If F-40 moves to a nonce, this script needs it too. The `billo_mode` cookie in §10.10 was never built. Update the design rather than build it.

```tsx
{dbMode ? (
  <script dangerouslySetInnerHTML={{ __html:
    `try{localStorage.setItem('billo-mode','${dbMode}')}catch(e){}` }} />
) : null}
<InitColorSchemeScript … />
```

### RC-36 · Input outlines are too faint

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 8 | [F-36](DESIGN_TO_CODEBASE_REVIEW.md#f-36--input-outlines-are-too-faint) |

- **What to change:** Swap the token.
- **Why:** Form fields are hard to find for low-vision users.
- **Files:** `src/theme/mui/theme.ts:229-235`
- **How:** One line.
- **Tests:** One assertion on the theme override.
- **Dependencies and risks:** None.

```ts
'& .MuiOutlinedInput-notchedOutline': { borderColor: billoVars.color.border.strong },
'&:hover .MuiOutlinedInput-notchedOutline': { borderColor: billoVars.color.text.secondary },
```

### RC-37 · An unsaved palette preview stays after leaving the page

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 8 | [F-37](DESIGN_TO_CODEBASE_REVIEW.md#f-37--an-unsaved-palette-preview-stays-after-leaving-the-page) |

- **What to change:** Restore on unmount.
- **Why:** The app appears to have saved a palette that it did not.
- **Files:** `src/theme/ui/PaletteEditorPanel.tsx:239-249`
- **How:** An effect cleanup that reads the latest saved values from a ref.
- **Tests:** E2E: preview, navigate, compare one CSS variable with the saved palette.
- **Dependencies and risks:** None.

```ts
const saved = React.useRef({ activeRef, customRecords });
saved.current = { activeRef, customRecords };
React.useEffect(() => () => {
  const bundle = resolveThemeBundle(saved.current.activeRef, saved.current.customRecords);
  applyLiveThemeCss(bundle.cssText, bundle.activeRef);
}, [applyLiveThemeCss]);
```

### RC-38 · The dependency audit fails, so CI will be red from the first run

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory | 5 | [F-38](DESIGN_TO_CODEBASE_REVIEW.md#f-38--the-dependency-audit-fails-so-ci-will-be-red-from-the-first-run) |

- **What to change:** Bound every array schema now (F-17). Upgrade Vitest to 4.1.12 or later, and refresh `next` and `prisma`. Plan Zod 4 as its own small change. For what remains, record each advisory id with a reason and a review date.
- **Why:** A permanently red gate gets ignored.
- **Files:** `package.json`; `pnpm-lock.yaml`; `.github/workflows/ci.yml` (last step)
- **How:** Explicit ignore list, never a lowered audit level.
- **Tests:** The full unit suite and a production build pass after each upgrade. `pnpm audit --audit-level=high` exits 0.
- **Dependencies and risks:** Check the PostCSS override with a build. Whether the Zod advisory applies to Billo's schemas was not confirmed, so bounding the arrays is a precaution.

```json
"pnpm": {
  "overrides": { "next>postcss": "^8.5.23" },
  "auditConfig": { "ignoreGhsas": ["GHSA-ggr8-5vv4-36mx", "GHSA-7589-6fvf-x4pw"] }
}
```

### RC-39 · No backups, migration job or runbook

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory before production | 7 | [F-39](DESIGN_TO_CODEBASE_REVIEW.md#f-39--no-backups-migration-job-or-runbook) |

- **What to change:** Add a CI build step; a manual "migrate production" workflow; a nightly encrypted `pg_dump`; one restore drill; a one-page runbook; `"engines": { "node": ">=22" }`.
- **Why:** With real money records, an untested backup is the only item here that cannot be fixed afterwards.
- **Files:** `.github/workflows/ci.yml`; `package.json` (no `engines`); missing: deploy and backup workflows, `planning/` drill record, runbook
- **How:** GitHub Actions only. No monitoring product, no staging environment beyond Vercel previews.
- **Tests:** Restore one dump into a new Neon branch and recompute balances for every group (§15.5 step 4).
- **Dependencies and risks:** F-12. `pg_dump` must be at least the server's major version.

```yaml
name: backup
on: { schedule: [{ cron: '30 20 * * *' }], workflow_dispatch: {} }   # 02:00 IST
jobs:
  dump:
    runs-on: ubuntu-latest
    steps:
      - run: |
          set -euo pipefail
          sudo apt-get update && sudo apt-get install -y age   # plus a pg client matching the server
          pg_dump --format=custom "$DIRECT_URL" | age -r "$AGE_PUBLIC_KEY" > billo.dump.age
        env: { DIRECT_URL: '${{ secrets.DIRECT_URL }}', AGE_PUBLIC_KEY: '${{ secrets.BACKUP_AGE_PUBLIC_KEY }}' }
      - uses: actions/upload-artifact@v4
        with: { name: 'billo-${{ github.run_id }}', path: billo.dump.age, retention-days: 30 }
```

### RC-40 · Production allows inline and eval scripts

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | `unsafe-eval` mandatory; nonce optional | 5 | [F-40](DESIGN_TO_CODEBASE_REVIEW.md#f-40--production-allows-inline-and-eval-scripts) |

- **What to change:** Remove `unsafe-eval` in production now. Treat the nonce as optional, since it needs middleware and changes how pages are rendered.
- **Why:** Defence in depth only.
- **Files:** `next.config.ts` (Content-Security-Policy)
- **How:** Environment check in the existing array.
- **Tests:** Production build: open each page and check the browser console for policy errors.
- **Dependencies and risks:** None.

```ts
const isDev = process.env.NODE_ENV !== 'production';
`script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
```

### RC-41 · E2E tests are skipped, unclean, and at least one is out of date

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Medium | Mandatory (four journeys); the rest optional | 7 | [F-41](DESIGN_TO_CODEBASE_REVIEW.md#f-41--e2e-tests-are-skipped-unclean-and-at-least-one-is-out-of-date) |

- **What to change:** Fix the stale expectation. Add a `webServer` block and a database created for the run. Automate four journeys first: create and split, settle and partially settle, edit after settlement, archive/restore/clear.
- **Why:** The bugs in F-04, F-05 and F-13 are exactly what a browser test finds.
- **Files:** `tests/e2e/auth-flow.spec.ts:34`, `:39`; `tests/e2e/responsive-axe.spec.ts:14`; `playwright.config.ts`
- **How:** One signed-in storage state. Unique names per run. The database is thrown away.
- **Tests:** This is the test work.
- **Dependencies and risks:** F-08, F-11, F-12.

```ts
webServer: {
  command: 'pnpm build && pnpm start',
  url: 'http://127.0.0.1:3000/sign-in',
  reuseExistingServer: !process.env.CI,
  env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? '' },
},
```

### RC-42 · Palettes have no size limits

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Low | Mandatory (small) | 8 | [F-42](DESIGN_TO_CODEBASE_REVIEW.md#f-42--palettes-have-no-size-limits) |

- **What to change:** Add bounds and a count check.
- **Why:** A buggy client could slow every page for that user.
- **Files:** `src/features/appearance/actions.ts:30-43`; `src/application/use-cases/appearance/palette-use-cases.ts`
- **How:** Zod `.max()` and one `count`.
- **Tests:** 13 seeds, 13 retired seeds and a 21st palette are all refused.
- **Dependencies and risks:** None.

```ts
seeds: z.array(seedInputSchema).min(1).max(12),
retiredSeeds: z.array(seedInputSchema).max(12).optional(),
// create: if ((await repo.countForUser(userId)) >= 20) return fail('VALIDATION_FAILED', 'You can keep up to 20 palettes.');
```

### RC-43 · Raising the seed count above five crashes every page

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Low | Optional until the count changes | 9 | [F-43](DESIGN_TO_CODEBASE_REVIEW.md#f-43--raising-the-seed-count-above-five-crashes-every-page) |

- **What to change:** Derive missing roles with the existing function, and check the range at start-up.
- **Why:** No effect today. It breaks the promise the configurable engine was built for.
- **Files:** `src/theme/palettes/builtins.ts:17-28` (`makeSeeds`); `src/theme/config.ts:33`
- **How:** About five lines.
- **Tests:** Build the default CSS with N = 3, 5 and 10.
- **Dependencies and risks:** None.

```ts
const hex = entries[role as keyof typeof entries] ?? deriveSeedForRole(role, pool);
if (n < 3 || n > ROLE_PRIORITY.length) throw new Error(`seedColorCount must be 3–${ROLE_PRIORITY.length}`);
```

### RC-44 · Palette editor rough edges

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Low | Optional, except the hex mismatch | 8 (hex), 9 (rest) | [F-44](DESIGN_TO_CODEBASE_REVIEW.md#f-44--palette-editor-rough-edges) |

- **What to change:** Use one `normalizeHex` in both paths, add a focus ring, and write the report in plain words.
- **Why:** The preview mismatch is the one that misleads.
- **Files:** `src/theme/ui/PaletteEditorPanel.tsx:212-217`, `:345`, `:374`, `:648`, `:830-838`
- **How:** Small edits. The 1,115-line file does not need restructuring.
- **Tests:** Unit test for `normalizeHex`.
- **Dependencies and risks:** None.

```ts
const normalizeHex = (raw: string) => (raw.trim().startsWith('#') ? raw.trim() : `#${raw.trim()}`);
```

### RC-45 · A few rules and helpers exist in more than one copy

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Low | Mandatory (delete the dead policy); rest optional | 5 | [F-45](DESIGN_TO_CODEBASE_REVIEW.md#f-45--a-few-rules-and-helpers-exist-in-more-than-one-copy) |

- **What to change:** Delete `expense-policies.ts` after confirming with a search. Move helpers only when you touch those files anyway.
- **Why:** Someone will one day edit the unused copy and believe the rule changed.
- **Files:** `src/domain/policies/expense-policies.ts` (unused) and `src/domain/expense-edit/expense-edit-rules.ts:19`; `safeNextPath` ×2; `zodFieldErrors`, `dateStringToUtcDate`, `UUID_REGEX`, `extractClientIp` in several files
- **How:** Deletion.
- **Tests:** Typecheck and the existing suite.
- **Dependencies and risks:** F-15 already merges `safeNextPath`, and F-07 removes the three lock copies.

```bash
grep -rn "expense-policies" src tests   # expect no result, then delete the file
```

### RC-46 · Live sync polls every 4–5 seconds and some pages are not refreshed

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Low | Optional | 9 | [F-46](DESIGN_TO_CODEBASE_REVIEW.md#f-46--live-sync-polls-every-45-seconds-and-some-pages-are-not-refreshed) |

- **What to change:** Poll every 20–30 seconds, plus at once when the tab regains focus (already built).
- **Why:** On a plan that pauses when idle, one forgotten open tab keeps the database running.
- **Files:** `src/features/groups/ui/GroupDetailView.tsx:136`; `src/features/ledger/ui/DashboardLiveSync.tsx:44`; `src/features/expenses/actions.ts:129` (omits `/analytics`)
- **How:** Change one number in two places. Do not add WebSockets.
- **Tests:** None.
- **Dependencies and risks:** None.

```ts
const LIVE_SYNC_INTERVAL_MS = 25_000;
```

### RC-47 · Every member's email is sent to every other member

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Low | Optional | 9 | [F-47](DESIGN_TO_CODEBASE_REVIEW.md#f-47--every-members-email-is-sent-to-every-other-member) |

- **What to change:** Show names. Add the email only where two members share a name.
- **Why:** Low among friends. Former members also receive the list.
- **Files:** `src/infrastructure/groups/prisma-group-repo.ts:141`, `:177`; `src/features/groups/ui/GroupDetailView.tsx:641`, `:858`
- **How:** Decide in the repository mapping, so the data never leaves the server.
- **Tests:** None beyond typecheck.
- **Dependencies and risks:** None.

```ts
email: duplicateNames.has(m.user.name) ? m.user.email : null,
```

### RC-48 · Parallel guesses can slightly exceed the sign-in limit

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Low | Optional | 9 | [F-48](DESIGN_TO_CODEBASE_REVIEW.md#f-48--parallel-guesses-can-slightly-exceed-the-sign-in-limit) |

- **What to change:** None needed for a private app. Note it in the code.
- **Why:** The per-IP limit (20) is consumed atomically first, so the extra guesses are few.
- **Files:** `src/application/use-cases/auth/sign-in-user.ts:57-80`
- **How:** If ever needed: consume first, and reset on success.
- **Tests:** None.
- **Dependencies and risks:** None.

```ts
// Accepted: parallel attempts may overshoot by a few; the per-IP limit still caps them.
```

### RC-49 · Archive and delete columns have no pairing check

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Low | Mandatory (free when done with F-03) | 3 | [F-49](DESIGN_TO_CODEBASE_REVIEW.md#f-49--archive-and-delete-columns-have-no-pairing-check) |

- **What to change:** Add both in the F-03 migration. Run `prisma migrate diff` on the dev branch to see whether the hand-written SQL causes drift (not verified).
- **Why:** The code always sets both. This guards against a later mistake.
- **Files:** `prisma/migrations/20261216130000_expense_archive/migration.sql`; `expense` table
- **How:** Same form as the existing checks.
- **Tests:** Covered by the constraint tests in F-11.
- **Dependencies and risks:** Ship inside the F-03 migration, not as a separate one.

```sql
ALTER TABLE "expense"
  ADD CONSTRAINT "expense_archived_pair_check" CHECK (("archived_at" IS NULL) = ("archived_by" IS NULL)),
  ADD CONSTRAINT "expense_deleted_pair_check"  CHECK (("deleted_at"  IS NULL) = ("deleted_by"  IS NULL));
```

### RC-50 · Creating an expense is not safe to retry

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Optional | Optional | 9 | [F-50](DESIGN_TO_CODEBASE_REVIEW.md#f-50--creating-an-expense-is-not-safe-to-retry) |

- **What to change:** If it happens in practice, add a nullable `idempotency_key` and reuse the settlement approach.
- **Why:** Duplicates are visible and deletable, so the harm is small once F-13 tells the user to check first.
- **Files:** `src/infrastructure/expenses/prisma-expense-repo.ts:86` (`createExpense`); `prisma/schema.prisma` (`Expense`)
- **How:** Same as settlements.
- **Logic:** Same key returns the original row.
- **Tests:** A replay returns the same id and writes one audit row.
- **Dependencies and risks:** F-13.

```sql
ALTER TABLE "expense" ADD COLUMN "idempotency_key" UUID;
CREATE UNIQUE INDEX "expense_group_idem_key" ON "expense" ("group_id", "idempotency_key");
```

### RC-51 · Theme details that differ from the design without hurting anyone

| Priority | Mandatory? | Roadmap batch | Finding |
|---|---|---|---|
| Optional | Optional | 9 | [F-51](DESIGN_TO_CODEBASE_REVIEW.md#f-51--theme-details-that-differ-from-the-design-without-hurting-anyone) |

- **What to change:** Raise the test to about 300 runs. Leave the rest unless you are already in the file.
- **Why:** No palette failed the contrast table in a sweep of 3,000 random palettes.
- **Files:** `src/theme/engine/generate-theme.ts:358`, `:380`, `:391`; `eslint-rules/billo-rules.mjs`; `src/theme/engine/theme-engine.test.ts:138`
- **How:** Not applicable.
- **Tests:** As above.
- **Dependencies and risks:** None.

```ts
fc.assert(fc.property(seedSetArb, contrastContract), { numRuns: 300 });
```

## Considered and not recommended

| Idea | Why not |
|---|---|
| Move business checks from repositories into use cases | They belong inside the lock. Large rewrite, no user benefit |
| Store balances in a table | Adds a second source of truth. Recalculating is fast at this size |
| Redis, queues, WebSockets | No problem in Billo today needs them |
| A separate archive table or an "archive batch" entity | Two columns on `settlement` are enough |
| Replace the SVG charts with Recharts | They work, and it would add a dependency |
| Serializable isolation | The group lock already orders financial writes |
| Split the large UI files up front | Do it only where you are already changing code |
| Remove the repository interfaces | Harmless, consistent, and used by tests |
| A hosted error tracker | Structured logs are enough for v1 (OD-13) |
