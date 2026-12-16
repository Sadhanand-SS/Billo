# Billo — Design Discrepancies

Where [BILLO_MASTER_DESIGN.md](../design/BILLO_MASTER_DESIGN.md) and the code disagree, as of 16 December 2026, 10:24 IST. The comparison was made against v0.4. The design has since moved to **v0.5**, which settles DD-01, DD-13 and DD-14. Rows still marked "Design" below are not done yet. A discrepancy is not always a defect: the last column says whether to change the **code**, the **design**, or both. Finding ids (F-nn) are in [DESIGN_TO_CODEBASE_REVIEW.md](DESIGN_TO_CODEBASE_REVIEW.md).

## Contents

1. [Implemented but missing from the master design](#1-implemented-but-missing-from-the-master-design)
2. [Design requirements not implemented](#2-design-requirements-not-implemented)
3. [Behaviour that differs from the design](#3-behaviour-that-differs-from-the-design)
4. [Ambiguous or contradictory requirements](#4-ambiguous-or-contradictory-requirements)
5. [Owner decisions](#5-owner-decisions)
6. [Documentation to update](#6-documentation-to-update)

---

## 1. Implemented but missing from the master design

### DD-01 · Archive all, Restore, Restore all, Clear all

These are intentional product decisions by the owner. They were missing from v0.4. **The design side is now done:** see §6.9 of the master design and [DR-009](../decisions/DR-009-bulk-expense-actions.md). The code still has to follow.

| Feature | Owner's intent | What the code does | Match |
|---|---|---|---|
| **Archive all** | Archives all active expenses; they stop affecting balances; recoverable | Moves them out of the list. **Balances, dashboard and analytics still count them**, and the dialog says so. Settlements are not handled. No audit event | No: F-01, F-03, F-07 |
| **Restore** (single) | Not stated separately | Returns one expense to the list, with no audit event and no warning about its settlements | No: F-03, F-07 |
| **Restore all** | Restored expenses take part in calculations again | True only in name, since they never stopped. No audit event | No: F-01, F-07 |
| **Clear all** | Soft-deletes active expenses, voids settlements, keeps audit, resets the group | Does so with full audit. Since 16 Dec it is refused while any balance is open. Can revive a paid debt if archived expenses exist | Partly: F-02, F-04, F-18, F-19 |
| **Reset settlements** (16 Dec) | Owner only, when no expenses remain | Voids leftover settlements when no expense of any kind remains, for any active member | Partly: F-18 |

**Change: code.** RC-01 to RC-04, RC-07 and RC-18 to RC-20.

### Other additions

| # | Addition | Assessment | Change |
|---|---|---|---|
| DD-02 | Dashboard analytics, combination filters, amount range, daily view, per-chart filters | Useful and working, apart from F-10 | Design: list them in §8 and §9.4 |
| DD-03 | Settlement pie chart | Mixes filtered and all-time money | Code (F-10), then design |
| DD-04 | Analytics in the main navigation | Fine | Design §9.3 |
| DD-05 | "Edited" chip; "Save to library" without activating; "Preview across app" | Fine once F-37 is fixed | Design §9.4, §10.9 |
| DD-06 | Live sync by polling | Sensible. Interval too short (F-46) | Design: add a short section, including that it depends on audit events |
| DD-07 | Offline banner | Designed, but its promise is untrue (F-13) | Code |
| DD-08 | `@neon/config`, `@neon/env`, `neon.ts`, `.neon` | Undocumented tooling | Design §11.7, or remove if unused |

---

## 2. Design requirements not implemented

| Requirement | State | Finding | Change |
|---|---|---|---|
| FR-BAL-3: total owed equals total owing | Not shown | F-31 | Code |
| §9.4: net per group on the groups list | Missing | F-31 | Code |
| §9.4: recent activity on the dashboard; quick add | Missing; "+" opens the groups page | F-31 | Owner (D5) |
| §9.3: balances side panel; Activity tab in a group | Missing. A global feed with a group filter exists | F-31 | Owner (D5). I would remove both from the design |
| §9.4: Indian digit grouping while typing | Missing | — | Optional |
| §9.5: financial actions disabled offline | Missing | F-13 | Code |
| §9.6: 44 px targets, input names, chart summaries | Partly | F-29 | Code |
| §10.10: saved mode on first frame; `billo_mode` cookie | Missing; browser storage used instead | F-35 | Code for the flash; design for the cookie |
| §11.6: every action validates with Zod; `INTERNAL` is logged | Partly | F-16, F-17 | Code |
| §12.13: application role without DDL rights | Missing | F-08 | Operations |
| §13.9: nonce for the inline script | Missing | F-40 | Optional |
| §14.3: integration tests | Missing except one auth test | F-11 | Code |
| §14.4: eight E2E journeys | One, skipped and out of date | F-41 | Code: four first |
| §15.1: git; separate local database | Missing | F-12, F-08 | Operations |
| §15.2–15.5: integration tests in CI, migration job, backups, restore drill | Missing | F-39 | Operations |
| FR-INV-9: email invitations | Deferred by design | — | None |

---

## 3. Behaviour that differs from the design

| # | Design says | Code does | Verdict | Change |
|---|---|---|---|---|
| DD-09 | §11.7: Recharts | Hand-written SVG charts | Better: one dependency fewer | Design |
| DD-10 | §11.2, §13.3: authorization in the application layer | Pure policies called inside the repository's locked transaction | Safer for this app | Design |
| — | §11.4: every financial mutation uses one helper | Archive and restore do not. Leave, remove and archive-group lock and check balances in their own transactions | Archive and restore must change. The others are fine, since they do not change balances | Code (F-07); design wording |
| — | A-14: balances ignore filters | "Remaining to settle" follows filters | Defect | Code (F-10) |
| — | §6.7: one key per form instance | The key changes on background refresh | Defect | Code (F-05) |
| — | §7.4 X6: reload after a version conflict | Dialog closes and input is lost | Defect | Code (F-24) |
| — | FR-EXP-7: history shows all changes | Date, method and shares omitted | Defect | Code (F-25) |
| — | §9.2: sticky bars at least 85% opaque; no glass on forms | 48–54%; glass on forms | First is a defect, second is taste | Code (F-34); optional |
| — | §10.8: MUI palette follows the generated theme | Fixed default colours | Defect | Code (F-33) |
| — | §10.8: `accentK` tokens above five seeds | Not built, and N ≥ 6 crashes | No effect at N = 5 | Code (F-43) when needed; note it in the design |
| — | INV-9: exactly one audit event per financial mutation | Clear all writes one per record | Better traceability | Design: allow one per affected record |

---

## 4. Ambiguous or contradictory requirements

| # | Issue | Suggested resolution |
|---|---|---|
| DD-11 | **OD-1, OD-5, OD-6 and OD-7 are still "open"**, yet the code implements option (a) for all four | Once confirmed (D6), record them in one short DR-011. The choices are sound and consistent with each other |
| DD-12 | **§6.7 does not say whether a settlement with a former member can be voided.** C-2 and INV-11 imply it cannot | State it (F-06) |
| DD-13 | **DR-001 says only `canRegister` must change for invite-only.** That function cannot look up a token, and no caller passes one | **Resolved:** corrected in [DR-010](../decisions/DR-010-invite-only-registration.md), which replaces DR-001 (F-09) |
| DD-14 | **"Clear all resets the group" versus "Clear all needs ₹0.00 first".** The guard added on 16 Dec narrowed the original description | **Resolved (D4):** the group must be settled first. Keep the guard |
| DD-15 | **Member filter in analytics.** With one member selected, totals still use full expense amounts and other members remain listed | Define it: "expenses involving this person", and say so on screen |
| — | **A-13 "deleted expenses are not restorable"** now reads as if it contradicted Restore | **Resolved** in v0.5 (A-13) |
| — | **"Archive" means two things:** a read-only group (OD-3) and set-aside expenses | **Resolved** in v0.5 (glossary) |
| — | **Who may see members' emails** is not specified | Decide with F-47 |

---

## 5. Owner decisions

### Decided, 16 December 2026

| # | Question | Decision | Implemented by |
|---|---|---|---|
| **D1** | What happens to settlements when expenses are archived? | **They are archived too,** and Restore all brings both back | RC-01, RC-03, RC-07 |
| **D2** | Open sign-up or invite-only? | **Invite-only** | RC-09 |
| **D3** | Who may use Clear all? | **The group owner only.** Archive and restore stay open to every active member | RC-18 |
| **D4** | Must a group be settled before its expenses are cleared? | **Yes.** Expenses cannot be cleared while any balance is open | Guard already in the code; RC-02 closes the remaining gap |

**How D4 was read:** "settled" means every member's balance is ₹0.00. It does not mean settlement records must be voided by hand first, since Clear all voids them itself. Leftover settlements with no expenses can still be reset, by the owner.

All four are recorded in DR-009, DR-010 and the master design v0.5.

### Still open

None of these blocks a batch.

| # | Decision | Recommendation | Until decided |
|---|---|---|---|
| **D5** | Build or drop: side panel, in-group Activity tab, dashboard recent activity, quick add | **Drop the first two. Build the last two later** | Nothing is built or dropped |
| **D6** | Confirm OD-1a, OD-5a, OD-6a and OD-7a | **Confirm all four** | The code already does this |

---

## 6. Documentation to update

| # | Document | Change |
|---|---|---|
| DD-16 | `README.md` | Says "pre-development. No application code exists yet" and lists Recharts. Replace with status, setup steps and commands |
| — | `docs/decisions/DR-009` | **Done.** Bulk expense actions |
| — | `docs/decisions/DR-010` | **Done.** Invite-only registration. DR-001 marked as superseded |
| — | `docs/decisions/DR-011` | To do, after D6: OD-1a, OD-5a, OD-6a, OD-7a |
| — | Master design v0.5 | **Done.** C-18, C-26, A-13, A-17, §6.9, "live", columns, trigger, matrix, tests |
| — | Master design, next version | To do: the remaining "Design" rows in §1 and §3, such as DD-02, DD-06, DD-09 and DD-10 |
| — | `.env.example` | Add `TEST_DATABASE_URL`. `NEXT_PUBLIC_APP_URL` is described as "for client-side auth calls", but is only a server-side fallback in `better-auth.ts`. Correct the comment |
| — | Runbook (new, one page) | Deploy, migrate, back up, restore, rotate secrets, set the owner email |
