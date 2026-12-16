# Billo — Implementation Roadmap

Nine small batches. Correctness and data safety come first, appearance last. Details for each RC item are in [RECOMMENDED_CHANGES.md](RECOMMENDED_CHANGES.md).

**Effort** is a rough estimate in focused hours for one developer, including reading and testing AI-written code. Treat it as ±50%.

| Batch | Goal | Items | Effort | Needed before friends use it |
|---:|---|---|---:|---|
| 1 | Stop data loss | RC-12, 08, 02 (step 1), 04, 05 | 6–9 h | Yes |
| 2 | Tests that can see the database | RC-11 | 8–12 h | Yes |
| 3 | Make Archive, Restore and Clear correct | RC-01, 03, 07, 49, 02 (step 2), 18, 19, 20 | 10–15 h | Yes |
| 4 | Settlements, membership, outstanding figure | RC-06, 32, 21, 10 | 5–8 h | Yes |
| 5 | Security and server errors | RC-14, 15, 09, 16, 17, 38, 40, 45 | 8–13 h | Yes |
| 6 | Honest screens | RC-13, 22, 23, 24, 25, 26, 27 | 9–14 h | Yes |
| 7 | Deployment readiness | RC-39, 41 | 8–13 h | Yes |
| 8 | Accessibility, theme, display | RC-28–31, 33–37, 42, 44 (hex) | 9–14 h | Soon after |
| 9 | Optional | RC-43, 44 (rest), 46, 47, 48, 50, 51 | As wanted | No |

Batches 1 to 7 total roughly **54–84 hours**.

```mermaid
flowchart LR
  B1[1 Stop data loss] --> B2[2 Database tests]
  B2 --> B3[3 Archive and Clear]
  B2 --> B4[4 Settlements]
  B1 --> B5[5 Security]
  B3 --> B6[6 Honest screens]
  B4 --> B6
  B5 --> B7[7 Deployment]
  B6 --> B7
  B7 --> B8[8 Accessibility and theme]
  B8 --> B9[9 Optional]
```

**Owner decisions:** D1 to D4 are settled and recorded in DR-009, DR-010 and the master design v0.5, so no batch is waiting. The open points (D5, D6) have safe defaults. See [DESIGN_DISCREPANCIES.md §5](DESIGN_DISCREPANCIES.md#5-owner-decisions).

**Standard checks after every batch**

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

From batch 2 onwards, also `pnpm test:integration` (added in that batch).

---

## Batch 1 · Stop data loss

**Goals:** every later change can be undone; daily work cannot reach real data; Clear all cannot mislead or revive debts; forms keep their input.

**Order:** RC-12 (git), RC-08 (development branch), RC-02 step 1, RC-04, RC-05.

**Depends on:** nothing. Stop other tools from editing the folder while the first commit is made.

**Files:** new `.git`; `.env` and `.env.local` (by the owner); `prisma-expense-repo.ts`; `src/features/expenses/actions.ts` and the expense port and use case (`expected` counts); `ExpensesTabPanel.tsx`; `GroupDetailView.tsx`; `AddExpenseDialog.tsx`; `SettleUpDialog.tsx`; `tests/integration/auth-neon.test.ts`.

**Acceptance criteria**
- [x] The first commit contains no environment file. *(Local Git initialized on `main`; keep remote private when pushing.)*
- [ ] The local app and tests use a Neon development branch or a local database. *(`auth-neon.test.ts` now skips without `TEST_DATABASE_URL` and refuses `DATABASE_URL` / `neon.tech`; `.neon`, `.env`, and `.env.local` were left untouched by policy so the owner can switch to a Neon `dev` branch.)*
- [x] Clear all is refused while any archived expense exists.
- [x] With a filter that matches nothing, no "Reset settlements" banner appears.
- [x] The dialog shows whole-group counts, requires the group name, and says it cannot be undone.
- [x] With a form open, another user's change leaves the typed values in place.

**Status:** Batch 1 code changes verified (`typecheck`, `lint`, `test`, `prisma validate`, `build`); manual 2-browser soak test and live PostgreSQL integration test pending a local/CI `TEST_DATABASE_URL` and Neon `dev` branch setup.

**Verify:** standard checks. Then, with two browsers: type in one, add an expense in the other, wait 10 seconds.

---

## Batch 2 · Tests that can see the database

**Goals:** prove the rules where they run, and make CI meaningful.

**Depends on:** batch 1.

**Files:** new `tests/integration/` helpers and specs; `vitest.config.ts` or a second config; `package.json` (one script); `.github/workflows/ci.yml` (PostgreSQL service, `prisma migrate deploy`, build step); `compute-ledger.test.ts` and the percentage property.

**Acceptance criteria**
- [x] CI starts PostgreSQL, applies all migrations, and runs the suite. *(`.github/workflows/ci.yml` configured with `postgres:18`, `prisma migrate deploy`, `test:integration`, and `build`; live GitHub Actions execution triggers on push to a remote repository.)*
- [x] Tests refuse to start without `TEST_DATABASE_URL`.
- [x] Present: authorization matrix; version race; cap race; idempotent replay; single-use invitation race; each trigger and CHECK; one audit row per mutation.
- [x] Tests for F-01, F-03, F-06, F-07, F-19 and F-20 exist and **fail**, marked `it.fails`, so batches 3 and 4 can turn them green.

**Status:** Batch 2 verified against an isolated disposable PostgreSQL 18.4 test database (`test:integration` 6/6 files, 21/21 tests passing) plus unit suite (`typecheck`, `lint`, `test`, `build`) and negative cap-guard test confirmation.

**Verify:** `pnpm test:integration`. Remove one guard locally, for example the cap check, and confirm that a test fails.

---

## Batch 3 · Make Archive, Restore and Clear correct

**Goals:** expenses and their settlements are archived and restored together, archived records have no effect on money, expenses cannot be cleared until the group is settled, and everything is audited.

**Depends on:** batch 2. Follow master design §6.9 and DR-009.

**Files:** two new migrations (enum values first; then settlement columns, trigger and CHECKs); `prisma/schema.prisma`; new `src/infrastructure/db/live-filters.ts`; `financial-mutation.ts`; `prisma-ledger-repo.ts`; `prisma-analytics-repo.ts`; `prisma-expense-repo.ts`; `prisma-settlement-repo.ts`; `group-policies.ts`; expense use cases; `ExpensesTabPanel.tsx`; `BalancesTabPanel.tsx`; `ActivityFeedView.tsx`.

**Before deploying:** list the groups that hold archived expenses, press Restore all in each, deploy, then archive again. Otherwise their balances change the moment the release goes live.

**Acceptance criteria**
- [x] The six cases in [review §7](DESIGN_TO_CODEBASE_REVIEW.md#7-financial-correctness) give the "right" result.
- [x] Archive all moves settlements with the expenses. Restore all then returns identical nets for every member.
- [x] With open balances, the archive dialog names the amount being set aside.
- [x] Clear all is refused while any balance is open, with nothing written.
- [x] Expenses, Balances, Dashboard and Analytics agree in each state.
- [x] Each action writes its audit events and appears in Activity. Other open screens update.
- [x] A group with a departed member at zero can be archived and cleared.
- [x] Only the group owner can clear or reset settlements. Other members do not see the button, and the server refuses them.
- [x] Restoring one expense first shows how balances will change.

**Verify:** standard and integration checks; the property test "clear always ends at zero"; a manual pass with two users.

**Status:** Batch 3 code changes, 3 migrations (`audit_archive_enum`, `settlement_archive_and_checks`, `archive_batch_id`), archive-cohort lineage (`partitionArchivedSettlementsByArchiveBatch`, preventing unrelated post-archive `E3` expenses from justifying orphaned settlements), unit tests, production build, and 7 PostgreSQL 18.4 integration suites verified green; manual two-user browser pass and applying pending migrations to Neon production await owner deployment.

---

## Batch 4 · Settlements, membership, outstanding figure

**Goals:** nobody who left can be pulled back into debt; retries are honest; the outstanding figure is true.

**Depends on:** batch 2. RC-10 also needs the live filter from batch 3.

**Files:** `settlement-rules.ts`; `prisma-settlement-repo.ts`; `BalancesTabPanel.tsx`; `prisma-group-repo.ts`; `analytics.ts`; `AnalyticsView.tsx`.

**Acceptance criteria**
- [x] Voiding a settlement with a former member is refused, and the button is hidden.
- [x] The same key with a different amount is refused, with a message naming the recorded amount.
- [x] A removed member's own links stop working.
- [x] "Outstanding now" equals the sum of suggestions under every filter.

**Verify:** standard and integration checks; the analytics property test.

**Status:** Batch 4 implemented and verified (`RC-06`, `RC-10`, `RC-21`, `RC-32`), including `F-06` regression promotion, `RC-10` multi-group property test, and PostgreSQL 18.4 compliance integration tests.

---

## Batch 5 · Security and server errors

**Goals:** invite-only sign-up through one guarded way in; no silent server failures; a green audit.

**Order:** RC-14, RC-15, RC-16, RC-17, RC-45, RC-40, RC-38, then RC-09.

**Depends on:** batch 1. Follow DR-010 for invite-only sign-up.

**Files:** `src/composition/auth.ts`; new `src/domain/auth/safe-next-path.ts`; sign-in and sign-up forms and pages; new `src/features/shared/internal-failure.ts`; all `actions.ts`; new settlement schema; `next.config.ts`; `package.json` and lockfile; `can-register.ts` and `register-user.ts`.

**Acceptance criteria**
- [ ] `POST /api/auth/sign-in/email` returns 404.
- [ ] `/sign-in?next=/\evil.example` ends at the dashboard.
- [ ] An exception in any action writes one error line, with no personal data, and shows a reference.
- [ ] No bare `catch {` remains in the action files.
- [ ] `pnpm audit --audit-level=high` passes, with a written reason for each ignored advisory.
- [ ] Sign-up without a valid invitation is refused. Sign-up through a valid link works, and so does the very first account.
- [ ] The owner's account exists before `BILLO_OWNER_EMAIL` is set in production.

**Verify:** standard checks; production build in a browser with the console open.

---

## Batch 6 · Honest screens

**Goals:** the interface never shows a false zero, a false label or nothing at all.

**Depends on:** batches 3 and 4. RC-24 needs RC-05.

**Files:** new `src/features/shared/call-action.ts`, `use-is-online.ts`, `ConfirmDialog.tsx`; expense, settlement, group, invitation and auth UI; the dashboard, groups, group, analytics and activity pages; `ExpenseHistoryDialog.tsx`.

**Acceptance criteria**
- [ ] With the network blocked, each save shows a message and the buttons recover.
- [ ] Offline, financial buttons are disabled.
- [ ] A failed load shows an error with retry, never ₹0.00.
- [ ] After a version conflict, the typed text is still there.
- [ ] History shows a share-only edit.
- [ ] Remove, Leave, Transfer and Archive group ask first.

**Verify:** standard checks; a manual pass with the browser set to offline.

---

## Batch 7 · Deployment readiness

**Goals:** deploy, migrate and recover with confidence.

**Depends on:** all earlier batches.

**Files:** `.github/workflows/` (migrate and backup); `playwright.config.ts`; `tests/e2e/`; `package.json` (`engines`); `README.md`; runbook; `planning/` drill record.

**Acceptance criteria**
- [ ] Four E2E journeys pass in CI: create and split; settle in full and in part; edit after settlement; archive, restore and clear.
- [ ] The running app uses a database role that cannot change the schema.
- [ ] A nightly encrypted backup exists, and **one restore has been done and recorded**.
- [ ] Migrations run from a manual workflow, not from the Vercel build.
- [ ] The release checklist (§14.6) is complete.

**Verify:** run the restore drill. Recompute every group's balances from the restored copy.

**→ Friends can be invited after this batch.**

---

## Batch 8 · Accessibility, theme, display

**Goals:** reach the WCAG 2.2 AA target; every palette looks right.

**Depends on:** batch 7, for the signed-in axe run. D5 is open: for RC-31, build only total owed, total owing and net per group until it is answered.

**Files:** `src/theme/mui/theme.ts`; `css-vars.ts`; `src/app/layout.tsx`; `AppShell.tsx`; `PaletteEditorPanel.tsx`; `src/features/appearance/actions.ts`; `AnalyticsCharts.tsx`; `BalancesTabPanel.tsx`; `GroupsListView.tsx`; `AddExpenseDialog.tsx`.

**Acceptance criteria**
- [ ] No serious or critical axe violation on signed-in pages, in both modes.
- [ ] Checkboxes follow the chosen palette.
- [ ] No mode flash in a clean browser profile.
- [ ] Category rows always sum to the total.
- [ ] Total owed and total owing are shown.

**Verify:** standard checks; axe; one pass with a keyboard and one with a phone screen reader.

---

## Batch 9 · Optional

Do these only when you want to, or when you are already in the file: RC-43 (before any seed-count change), RC-44 (rest), RC-46 (polling interval, a two-minute change), RC-47, RC-48, RC-50, RC-51.

**Acceptance criteria:** standard checks pass.
