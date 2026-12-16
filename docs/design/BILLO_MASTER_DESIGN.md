# Billo — Master Design Document

| | |
|---|---|
| **Status** | v0.5. An implementation exists. It does not yet match C-18 (invite-only) and C-26 (archive, restore, clear); see [the roadmap](../reviews/IMPLEMENTATION_ROADMAP.md) |
| **Date** | 2026-12-14 |
| **Owner** | Product owner and sole developer of Billo |
| **Audience** | AI coding agents and developers implementing Billo |
| **Authority** | Single source of truth for product, financial rules, architecture and design |

---

## Table of contents

0. [Document control](#0-document-control)
1. [How to use this document](#1-how-to-use-this-document)
2. [Product overview](#2-product-overview)
3. [Glossary](#3-glossary)
4. [Decision register](#4-decision-register)
5. [Functional requirements](#5-functional-requirements)
6. [Financial model and ledger](#6-financial-model-and-ledger)
7. [Editing expenses after settlements](#7-editing-expenses-after-settlements)
8. [Analytics definitions](#8-analytics-definitions)
9. [UI/UX and brand](#9-uiux-and-brand)
10. [Theme engine (configurable multi-colour)](#10-theme-engine-configurable-multi-colour)
11. [Architecture and code organisation](#11-architecture-and-code-organisation)
12. [Database design](#12-database-design)
13. [Security and data integrity](#13-security-and-data-integrity)
14. [Testing strategy](#14-testing-strategy)
15. [Deployment and operations](#15-deployment-and-operations)
16. [Implementation roadmap and estimates](#16-implementation-roadmap-and-estimates)
17. [Facts to verify before implementation](#17-facts-to-verify-before-implementation)
18. [Requirement coverage](#18-requirement-coverage)
19. [Change log](#19-change-log)

---

## 0. Document control

- This document describes the **intended** system. Most of it is implemented. Known gaps between this document and the code are listed in [DESIGN_DISCREPANCIES.md](../reviews/DESIGN_DISCREPANCIES.md).
- Detailed sub-documents may later be added under `docs/architecture`, `docs/database`, `docs/ui-ux` and `docs/decisions`. Until they exist, this document is complete on its own.
- A later sub-document may refine a section here, but may not contradict it. Any conflict is resolved by updating this document.

---

## 1. How to use this document

Read this section before anything else.

### 1.1 Labels

Every requirement, rule and choice carries one of these labels:

| Label | Meaning | What an implementer may do |
|---|---|---|
| **[C]** Confirmed | Decided by the product owner | Implement as written |
| **[A-n]** Assumption | A reasonable default chosen by the designer, not confirmed | Implement it, but keep it easy to change. It may be overturned |
| **[OD-n]** Open decision | Not decided | Do not choose quietly. Implement behind the named policy function, using the *recommended* option only as a placeholder, and raise it with the owner before the phase that depends on it is closed |
| **[V]** Verify | A third-party fact written from memory | Check it against current documentation before relying on it (see [§17](#17-facts-to-verify-before-implementation)) |

Code examples marked *conceptual* show intent and shape. They are not prescribed APIs.

### 1.2 Rules for AI agents and developers

1. **This document wins.** If code, a comment or a ticket contradicts it, stop and raise the conflict. Do not resolve it by editing whichever is more convenient.
2. **Never settle an open decision in code.** When the owner decides one, record it as a short decision record in `docs/decisions/` (`DR-NNN-short-title.md`: context, decision, reason, date). Then update [§4](#4-decision-register) and [§19](#19-change-log) in the same change.
3. **Keep behaviour and document in step.** A change that alters behaviour described here updates this document in the same commit.
4. **Non-negotiable engineering rules:**
   - Money is integer paise. No floating-point arithmetic touches money, anywhere ([§6.1](#61-money-representation)).
   - Every financial mutation runs through the single mutation pipeline ([§11.4](#114-the-financial-mutation-pipeline)): authorize, lock, validate, write, audit, commit.
   - The server recomputes every share from the split inputs. It never trusts a client-sent share or total.
   - UI components never import Prisma or any infrastructure module.
   - UI components use semantic theme tokens only. No raw colour values, and no seed indexes ([§10.8](#108-semantic-token-system)).
   - Nothing scatters the number of seed colours. It lives in one configuration value ([§10.3](#103-configuration)).
   - Domain logic is covered by tests before it is wired to the UI ([§14](#14-testing-strategy)).
5. **Understanding is part of the work.** Generated code that the developer cannot explain is not finished. Budget for review ([§16.3](#163-estimates)).
6. **Where to look before each area:**

| Working on | Read first |
|---|---|
| Splits, balances, settlements | §6, §7, §12.6–12.8, §14.2 |
| Groups, invitations, membership | §5.2–5.3, §12.3–12.5, §13.3 |
| Analytics and dashboard | §8, §9.4 |
| Theme, palettes, tokens | §10, §9.2, §12.10–12.11 |
| Any database change | §12, §13.6 |
| Deployment, backups | §15 |

---

## 2. Product overview

### 2.1 What Billo is [C]

Billo is a private, responsive web application for a small group of friends who regularly share expenses. It records who paid for what, splits each expense fairly, shows who owes whom, records repayments, and explains where the group's money went.

- **Users:** about 5–20 people who know each other.
- **Not** a public SaaS product. There is no commercial model, subscription or marketing site.
- **Currency:** INR only, formatted in the Indian system (₹1,00,000.00).
- **Platform:** responsive web, mobile-first, usable on phone, tablet and desktop.

### 2.2 Core jobs

1. Create groups and invite friends.
2. Record a shared expense and split it fairly.
3. See, at a glance, who paid and who owes.
4. Record a repayment, in full or in part.
5. Understand spending over time, by category and by person.
6. Settle up with as few transfers as is practical.

### 2.3 Scope

**In scope for v1 [C]:**
- Email/password accounts.
- Groups, memberships and invitations.
- Expenses with equal, exact and percentage splits.
- A ledger with balances, pairwise debts and settlement suggestions.
- Partial settlements.
- Editing expenses after settlements, with full audit history.
- Analytics.
- The configurable multi-colour theme engine.
- Responsive layouts and restrained animation.

**Out of scope for v1 [C]:**
- Social login.
- Currencies other than INR.
- Native mobile apps.
- Payment integration: Billo records repayments made elsewhere (UPI, cash). It never moves money.
- Microservices, Redis, queues, background workers and multi-region deployment.

**Deferred [C]:** email invitations and email-based password reset ship once email delivery is added (see OD-8).

### 2.4 Brand direction [C]

- **Personality:** minimal with personality; friendly, modern and polished. Simple enough for daily use, distinctive without hurting usability. Not corporate, not "banking software".
- **Brand independence:** the Billo identity (logo, wordmark, favicon, sign-in screens) uses fixed brand colours. It never changes with a user's palette ([§10.2](#102-brand-versus-user-palette)).

---

## 3. Glossary

These terms are used with exactly these meanings throughout the document and the code.

| Term | Definition |
|---|---|
| **Paise** | Integer minor unit of INR. ₹1 = 100 paise. All stored and computed amounts are paise |
| **Basis points (bp)** | Integer hundredths of a percent. 100% = 10,000 bp; 33.33% = 3,333 bp |
| **Group** | A set of people sharing expenses. Stored as `expense_group` |
| **Member** | A user with a membership row in a group |
| **Active member** | A member whose status is `ACTIVE`. Only active members can be payers or participants in new or edited expenses, or parties to new settlements |
| **Former member** | A member whose status is `LEFT` or `REMOVED`. Their history stays |
| **Owner** | The member with role `OWNER`. One per group |
| **Invitation** | A secure, expiring, revocable link that lets a signed-in user join a group |
| **Pending invitee** | Someone holding an invitation they have not accepted. They are **not** a member and cannot take part in anything |
| **Expense** | A purchase paid by one payer and shared among participants |
| **Payer** | The member who paid the full expense amount |
| **Participant** | A member who carries a share of an expense. The payer may or may not be a participant |
| **Share** | The final integer paise a participant owes towards an expense. Stored per participant |
| **Split method** | How shares are computed: `EQUAL`, `EXACT` or `PERCENTAGE` |
| **Settlement** | A recorded repayment from one member to another. It is not spending |
| **Void** | Marking a settlement as cancelled without deleting it (only if OD-7 allows voids) |
| **Live** | An expense that is neither deleted nor archived, or a settlement that is neither voided nor archived |
| **Archived (expense or settlement)** | Set aside by Archive all. It has no effect on any balance or figure, and can be restored. Not the same as an *archived group*, which is a read-only group (OD-3) |
| **Cleared** | Removed from the group by Clear all: expenses soft-deleted, settlements voided. Cannot be restored in the app |
| **Ledger** | The set of live expenses, their splits and live settlements in a group. All balances are derived from it |
| **Net balance** | Per member: paid − shares + settlements sent − settlements received. **Positive means the member is owed money** |
| **Pair balance** | The derived amount one member owes another directly, after settlements between them |
| **Credit** | A positive net balance that arose because a member paid back more than they now owe, typically after an edit |
| **Suggestion** | A proposed transfer that moves net balances towards zero |
| **Audit event** | An append-only record of a change, with before and after states and financial effects |
| **Seed colour** | One user-chosen colour in a palette. Each seed has a role |
| **Seed role** | The stable meaning of a seed (`primary`, `neutral`, …). Code refers to roles, never positions |
| **Palette** | A named set of seeds, exactly as many as the configured seed count |
| **Seed count (N)** | The configured number of seeds per palette. **N = 5 in v1** |
| **Semantic token** | A named UI colour role (`color.primary.main`). Components use only these |
| **Theme mode** | The user's choice: `light`, `dark` or `system` |
| **Scheme** | The resolved light or dark token set generated from a palette |

---

## 4. Decision register

### 4.1 Confirmed decisions [C]

| # | Decision | Requirement |
|---|---|---|
| C-1 | Individual contribution | Show both amount personally paid **and** assigned expense share, as separate metrics |
| C-2 | Leaving groups | Blocked while outstanding balances remain (exact test is OD-1) |
| C-3 | Editing expenses after settlements | Allowed. Settlements stay immutable, balances recalculate, full audit history |
| C-4 | Pending invitations | Must be accepted before any participation |
| C-5 | Authentication | Email and password only, through a maintained library |
| C-6 | Currency | INR only |
| C-7 | Application type | Private application for friends, about 5–20 users |
| C-8 | Money representation | Integer paise. Percentages in basis points |
| C-9 | Balances | Derived from the ledger, never stored as the source of truth |
| C-10 | Suggestions | Greedy minimum-cash-flow is acceptable. It is not guaranteed minimal |
| C-11 | Reporting timezone | Asia/Kolkata |
| C-12 | Theme seed count | **5 seeds per palette in v1. The architecture must support a configurable count** |
| C-13 | Theme modes | Light, dark and system, each generated from the same palette |
| C-14 | Invitations | Shareable links now, email later. Hashed tokens, expiry, revocation, single- or capped-use |
| C-15 | API style | Server Actions with Zod. No separate REST API unless a future need appears |
| C-16 | Architecture | Modular monolith with domain, application, infrastructure and presentation layers |
| C-17 | Members invite | Any active member may create an invitation |
| C-18 | Registration policy (OD-4) | **Invite-only sign-up** (`OD-4a`), behind `canRegister`. The first account in an empty database is the only exception ([DR-010](../decisions/DR-010-invite-only-registration.md), superseding [DR-001](../decisions/DR-001-registration-policy.md)) |
| C-19 | Password reset (OD-8) | Owner-issued one-time reset link shared in chat (`OD-8b`), single-use, expiring, hashed token ([DR-002](../decisions/DR-002-password-reset-mechanism.md)) |
| C-20 | Group archiving (OD-3) | Archive only when all net balances are 0; owner only; reversible ([DR-003](../decisions/DR-003-group-archiving.md)) |
| C-21 | Former member access (OD-9) | Read-only access to group history (`OD-9a`), behind `canViewGroup` ([DR-004](../decisions/DR-004-former-member-access.md)) |
| C-22 | Member removal & owner departure (OD-10) | Removal follows the same balance rule as leaving; owner must transfer ownership before leaving ([DR-005](../decisions/DR-005-member-removal-and-ownership.md)) |
| C-23 | Expense edit/delete permissions (OD-2) | Any active member may edit or soft-delete an expense, behind `canEditExpense` ([DR-006](../decisions/DR-006-expense-edit-permissions.md)) |
| C-24 | Max expense amount (OD-11) | ₹10,00,000.00 (`100,000,000` paise) maximum per expense ([DR-007](../decisions/DR-007-max-expense-amount.md)) |
| C-25 | Future-dated expenses (OD-12) | Not allowed; at most today in `Asia/Kolkata` ([DR-008](../decisions/DR-008-future-dated-expenses.md)) |
| C-26 | Archive all, Restore, Clear all | Settlements are archived and restored together with expenses. Archived records affect no figure. Expenses cannot be cleared until every balance is 0. Clear all is owner only ([§6.9](#69-archive-restore-and-clear), [DR-009](../decisions/DR-009-bulk-expense-actions.md)) |

### 4.2 Assumptions [A]

Defaults chosen to make the design complete. Each may be overturned without redesign.

| # | Assumption | Why this default |
|---|---|---|
| A-1 | Equal-split remainder paise go one each to participants in ascending order of user id. Percentage remainders use largest remainder, ties broken by user id | Deterministic and independent of input order, so a recompute always gives the same result |
| A-2 | Every participant's final share must be at least 1 paisa | A zero-share participant is meaningless and confuses the ledger |
| A-3 | Percentages are entered with at most 2 decimals and stored as basis points | Matches the 10,000 bp rule exactly |
| A-4 | The payer need not be a participant | "I paid for your tickets" is common |
| A-5 | Categories are a fixed list in code: Food & drinks, Groceries, Transport, Travel, Stay, Rent, Utilities, Entertainment, Shopping, Health, Gifts, Other | No category management UI is needed for 5–20 users |
| A-6 | All timestamps are displayed in Asia/Kolkata | Single-region friend group. Revisit if members live abroad |
| A-7 | Invitation defaults: expires after 7 days, single use. The inviter may set up to 10 uses | Balances convenience against a link leaking |
| A-8 | Financial mutations are never optimistic in the UI. The screen waits for the server | A briefly wrong balance is worse than a short spinner |
| A-9 | Custom palettes belong to one user and are not shared. At most 20 per user | Simplest storage and authorization |
| A-10 | Theme and preference changes are not audited | They are not financial |
| A-11 | Recording a settlement with the same payer, payee and amount within 10 minutes of another asks for explicit confirmation | Catches accidental double entry that an idempotency key cannot (two separate forms) |
| A-12 | A former member can rejoin with a new invitation. Their membership row is reactivated | Keeps one row per person per group |
| A-13 | Deleted and cleared expenses are soft-deleted and not restorable in v1. *Archived* expenses are restorable (C-26) | Restore adds UI and rules for little value. Archive covers the need to set things aside |
| A-14 | Balances and suggestions are all-time. Date-range filters apply to spending analytics only | A balance "for March" has no meaning once debts carry over |
| A-15 | Accessibility target is WCAG 2.2 level AA | Standard, achievable target |
| A-16 | A palette may contain near-identical seeds. Billo warns but does not block | The user owns their taste. Charts compensate ([§10.7.6](#1076-similar-seed-colours)) |
| A-17 | Restoring a single archived expense leaves its settlements archived. Billo shows the balance change and asks for confirmation first | Settlements are between people, not tied to an expense, so Billo cannot know which repayment covered it. Restore all is the exact reversal |

### 4.3 Open decisions [OD]

Each has a recommended option. The recommendation is a placeholder until the owner confirms it.

**OD-1 and OD-5 are coupled and must be decided together.**

| # | Question | Options | Recommended | Needed before |
|---|---|---|---|---|
| **OD-1** | Does leaving require every pair balance to be zero, or only the member's net balance? | (a) Net balance = 0. (b) Every pair balance = 0 | **(a)**, if OD-5 is (a). See [§6.8](#68-why-od-1-and-od-5-are-coupled) | Phase 7 |
| **OD-2** | *Resolved → C-23* (Any active member, behind `canEditExpense`) | (a) Any active member. (b) The creator, the payer or the owner. (c) The creator or the owner only | **(a)** chosen ([DR-006](../decisions/DR-006-expense-edit-permissions.md)) | Phase 4 |
| **OD-3** | *Resolved → C-20* (Archive only at zero balances; owner only; reversible) | (a) Archive only, when every net balance is 0; owner only; reversible. (b) Archive at any time, read-only. (c) Also allow hard delete | **(a)** chosen ([DR-003](../decisions/DR-003-group-archiving.md)) | Phase 3 |
| **OD-4** | *Resolved → C-18* (Invite-only, behind `canRegister`) | (a) Invite-only sign-up. (b) Open sign-up | **(a)** chosen ([DR-010](../decisions/DR-010-invite-only-registration.md)). Replaces the earlier choice of (b) | Phase 2 |
| **OD-5** | Which balance is authoritative for settlements and suggestions? | (a) **Net-authoritative:** suggestions may cross pairs (A pays C on behalf of B); a settlement needs payer net < 0 and payee net > 0, amount ≤ min(\|payer net\|, payee net). (b) **Pair-authoritative:** suggestions only net each pair; a settlement amount ≤ the pair debt | **(a)**. It is the only option that delivers "optimized" suggestions | Phase 6 |
| **OD-6** | Who can record a settlement? | (a) Either party (payer or payee). (b) Any active member. (c) Payer records, payee confirms | **(a)** | Phase 6 |
| **OD-7** | Can settlements be voided? By whom? | (a) Either party may void, with a reason, audited. (b) Never. Corrections only via a reverse settlement | **(a)** | Phase 6 |
| **OD-8** | *Resolved → C-19* (Owner-issued one-time reset link) | (a) Add email (Resend) in v1, standard reset flow. (b) Owner-issued one-time reset link shared in chat. (c) No reset until email exists | **(b)** chosen ([DR-002](../decisions/DR-002-password-reset-mechanism.md)) | Phase 2 |
| **OD-9** | *Resolved → C-21* (Read-only history access for former members) | (a) Read-only access. (b) No access | **(a)** chosen ([DR-004](../decisions/DR-004-former-member-access.md)) | Phase 3 |
| **OD-10** | *Resolved → C-22* (Member removal and owner departure) | Removal by owner follows the same balance rule as leaving (OD-1). The owner must transfer ownership before leaving | Confirmed ([DR-005](../decisions/DR-005-member-removal-and-ownership.md)) | Phase 3 |
| **OD-11** | *Resolved → C-24* (₹10,00,000 / 100,000,000 paise) | Proposed ₹10,00,000 (100,000,000 paise) | Confirmed ([DR-007](../decisions/DR-007-max-expense-amount.md)) | Phase 4 |
| **OD-12** | *Resolved → C-25* (No future dates beyond today in Asia/Kolkata) | (a) No, at most today (Asia/Kolkata). (b) Up to 30 days ahead | **(a)** chosen ([DR-008](../decisions/DR-008-future-dated-expenses.md)) | Phase 4 |
| **OD-13** | Error monitoring | (a) Vercel logs only. (b) Add a free-tier error tracker | **(a)** for v1 | Phase 12 |
| **OD-14** | Account deletion | Not in v1. If added: anonymise the user (name → "Former user", email removed) rather than delete, because financial history references them | Out of v1 | — |

**How code isolates open decisions:** each one sits behind exactly one domain policy function, so changing the decision touches one place.

| Decision | Policy function |
|---|---|
| OD-1 | `canLeaveGroup` |
| OD-2 | `canEditExpense` |
| OD-3 | `canArchiveGroup` |
| OD-4 | `canRegister` |
| OD-5 | `validateSettlement` and `suggestSettlements` |
| OD-6 | `canRecordSettlement` |
| OD-7 | `canVoidSettlement` |
| OD-9 | `canViewGroup` |
| C-26 (who may clear) | `canClearGroup` |

---

## 5. Functional requirements

Each requirement has an ID for traceability. Acceptance criteria (AC) are testable statements.

### 5.1 Authentication and accounts

| ID | Requirement | Label |
|---|---|---|
| FR-AUTH-1 | Register with name, email and password | C |
| FR-AUTH-2 | Sign in and sign out. Signing out ends the current session | C |
| FR-AUTH-3 | Passwords are hashed by the maintained authentication library. Billo never stores or logs a plain password | C |
| FR-AUTH-4 | Every route except sign-in, sign-up, password reset and the invitation landing page requires a session | C |
| FR-AUTH-5 | Sessions are server-validated, using `httpOnly`, `Secure`, `SameSite=Lax` cookies | C |
| FR-AUTH-6 | Password reset uses a single-use, expiring, hashed token, once email exists (see OD-8 for the interim) | C / OD-8 |
| FR-AUTH-7 | Sign-in, sign-up and reset are rate limited per email and per IP ([§13.5](#135-rate-limiting)) | C |
| FR-AUTH-8 | Registration requires a valid invitation link, except for the first account in an empty database. Gated by `canRegister` | C-18 |
| FR-AUTH-9 | Minimum password length 10 characters. No composition rules | A |
| FR-AUTH-10 | A user can sign out of all sessions from their profile | A |

**AC:**
- An unauthenticated request to any protected route redirects to sign-in, and no protected data is rendered.
- A stored password value is never equal to, or reversible to, the plain password.
- The 6th failed sign-in for one email within 15 minutes is refused, even with the right password. The exact threshold follows the library's limiter configuration.
- Sign-up without an invitation, or with one that is expired, revoked or used up, creates no account by any route, including a direct call to the authentication library's endpoint.

### 5.2 Groups and membership

| ID | Requirement | Label |
|---|---|---|
| FR-GRP-1 | Any user can create a group and becomes its `OWNER` | C |
| FR-GRP-2 | A user can belong to any number of groups | C |
| FR-GRP-3 | Active members can see the member list with status and role | C |
| FR-GRP-4 | The owner can edit the group name and description | C |
| FR-GRP-5 | Groups can be archived (conditions: OD-3). Archived groups are read-only | C / OD-3 |
| FR-GRP-6 | Membership has a role (`OWNER`, `MEMBER`) and a status (`ACTIVE`, `LEFT`, `REMOVED`) | C |
| FR-GRP-7 | A member may leave only when `canLeaveGroup` allows it (C-2, OD-1) | C / OD-1 |
| FR-GRP-8 | The owner may remove a member under the same balance rule (OD-10) | OD-10 |
| FR-GRP-9 | Leaving or removal never deletes history. Former members' expenses, splits, settlements and audit events remain | C |

**Membership state machine:**

```mermaid
stateDiagram-v2
    [*] --> ACTIVE: accept invitation / create group (as OWNER)
    ACTIVE --> LEFT: leave (canLeaveGroup = true)
    ACTIVE --> REMOVED: owner removes (balance rule, OD-10)
    LEFT --> ACTIVE: accepts a new invitation (A-12)
    REMOVED --> ACTIVE: accepts a new invitation (A-12)
```

**AC:**
- A user who is not an active member receives `NOT_A_MEMBER` for any group mutation, and cannot read group data (except as OD-9 allows).
- Leaving with a non-zero balance (per OD-1) fails with `OUTSTANDING_BALANCE`, and the response states the amount.

### 5.3 Invitations

| ID | Requirement | Label |
|---|---|---|
| FR-INV-1 | Any active member can create an invitation link for a non-archived group | C |
| FR-INV-2 | A token is 32 random bytes from a cryptographically secure generator, encoded base64url, and appears only in the link. Storage holds its SHA-256 hash only | C |
| FR-INV-3 | Each invitation has an expiry (default 7 days) and a use cap (default 1, at most 10) | C / A-7 |
| FR-INV-4 | The creator or the owner can revoke an invitation. A revoked invitation cannot be accepted | C |
| FR-INV-5 | Opening a link shows the group name and inviter. The user must sign in or sign up, then choose **Accept** or **Decline** | C |
| FR-INV-6 | Accepting creates or reactivates an `ACTIVE` membership. Until then the person is not a member (C-4) | C |
| FR-INV-7 | Declining records the response and creates no membership | C |
| FR-INV-8 | No static, reusable group codes exist | C |
| FR-INV-9 | Email invitations are a later addition. The schema allows an optional invitee email ([§12.5](#125-invitation-and-invitation_response)) | C |

**Invitation state machine:**

```mermaid
stateDiagram-v2
    [*] --> OPEN: created
    OPEN --> OPEN: accepted (use_count < max_uses)
    OPEN --> EXHAUSTED: accepted (use_count reaches max_uses)
    OPEN --> REVOKED: revoked by creator or owner
    OPEN --> EXPIRED: now > expires_at
    EXHAUSTED --> [*]
    REVOKED --> [*]
    EXPIRED --> [*]
```

`EXHAUSTED` and `EXPIRED` are derived (from `use_count` and `expires_at`), not stored.

**AC:**
- Two users accepting a single-use link at the same moment produces exactly one membership. The other receives `INVITATION_EXHAUSTED` (enforced by an atomic conditional update, [§12.5](#125-invitation-and-invitation_response)).
- A database dump never contains a usable invitation token.
- A pending invitee does not appear in any payer or participant picker.

### 5.4 Expenses

| ID | Requirement | Label |
|---|---|---|
| FR-EXP-1 | An expense has a description (1–140 characters), amount, date, category, payer, participants and a split method | C |
| FR-EXP-2 | Payer and participants must be active members at the time of saving | C |
| FR-EXP-3 | Split methods are `EQUAL`, `EXACT` and `PERCENTAGE` ([§6.3](#63-split-algorithms)) | C |
| FR-EXP-4 | The split is validated on the server before saving. The final share of every participant is stored | C |
| FR-EXP-5 | Expenses can be edited and deleted, subject to `canEditExpense` (OD-2) and [§7](#7-editing-expenses-after-settlements) | C / OD-2 |
| FR-EXP-6 | Deletion is a soft delete. The expense leaves the ledger and stays in the audit history | C / A-13 |
| FR-EXP-7 | Every expense shows its history (created, each edit, deletion), with actor, time and changes | C |
| FR-EXP-8 | Expense lists can be filtered by date range, category and member (as payer or participant) | C |
| FR-EXP-9 | The amount range is 1 paisa to the maximum in OD-11. The amount in paise must be at least the number of participants (A-2) | OD-11 / A-2 |
| FR-EXP-10 | The expense date is a calendar date in Asia/Kolkata. It defaults to today. Future dates follow OD-12 | C / OD-12 |
| FR-EXP-11 | Any active member can archive all live expenses of a group. Live settlements are archived with them ([§6.9](#69-archive-restore-and-clear)) | C-26 |
| FR-EXP-12 | Any active member can restore all archived expenses and settlements, or a single archived expense | C-26 / A-17 |
| FR-EXP-13 | The group owner can clear all live expenses and settlements, only when every net balance is 0 | C-26 |
| FR-EXP-14 | When no expenses remain, active or archived, the owner can reset leftover settlements | C-26 |

**AC:**
- Saving an `EXACT` split whose shares total ₹999.99 against an amount of ₹1,000.00 fails with `SPLIT_SUM_MISMATCH`. The response names the ₹0.01 difference.
- A client that sends tampered shares has them ignored: the server recomputes them from the method and its inputs.
- A deleted expense no longer affects any balance or analytics figure, and its history remains visible.
- An archived expense or settlement affects no balance, suggestion, cap, dashboard or analytics figure.
- Archive all followed by Restore all gives every member exactly the balance they had before.
- Clear all with any non-zero balance fails with `OUTSTANDING_BALANCE` and changes nothing. After a successful Clear all, every balance is 0.

### 5.5 Balances, settlements and suggestions

| ID | Requirement | Label |
|---|---|---|
| FR-BAL-1 | Show each member's net balance in the group. A positive net means they are owed | C |
| FR-BAL-2 | Show pair balances ("between you and Bharat") | C |
| FR-BAL-3 | Show group totals: total owed equals total owing | C |
| FR-BAL-4 | Show suggested settlements from `suggestSettlements` (greedy, OD-5) | C / OD-5 |
| FR-SET-1 | Record a settlement: payer, payee, amount, date and an optional note | C |
| FR-SET-2 | Partial settlements are allowed: any amount up to the cap in `validateSettlement` | C / OD-5 |
| FR-SET-3 | Settlement history is listed per group, newest first | C |
| FR-SET-4 | Duplicate protection uses an idempotency key per form submission (hard) and the 10-minute check (soft, A-11) | C / A-11 |
| FR-SET-5 | Both parties must be active members and different people | C |
| FR-SET-6 | Settlements are never edited or deleted. Cancellation is a void, if OD-7 allows it | C / OD-7 |
| FR-SET-7 | Settlements never count as spending | C |

**AC:**
- Submitting the same settlement form twice (network retry) creates one settlement, and the second call returns the first result.
- A settlement whose payer and payee are the same person is rejected.
- After any sequence of expenses, edits, deletions and settlements, the net balances of a group sum to exactly 0 paise.

### 5.6 Analytics

Defined precisely in [§8](#8-analytics-definitions).

- **FR-ANA-1:** total group spending.
- **FR-ANA-2:** monthly trends.
- **FR-ANA-3:** category breakdown.
- **FR-ANA-4:** individual amount paid.
- **FR-ANA-5:** individual assigned share.
- **FR-ANA-6:** group-wise spending.
- **FR-ANA-7:** outstanding balances.
- **FR-ANA-8:** date-range filters.

All are [C].

---

## 6. Financial model and ledger

Financial correctness is Billo's most important quality. Small group size does not reduce it: a wrong balance between friends costs trust, and nothing else in the product can make up for that.

### 6.1 Money representation

**Rules [C]:**
- Every amount is an integer number of paise: in memory, in the database and on the wire.
- `parseFloat`, `Number(text)` on user input, `toFixed` and floating division are forbidden on money.
- Integer division is done as `(a - a % n) / n`. Each step is exact for safe integers.

**Bounds:**
- An expense is at most 100,000,000 paise (₹10,00,000; OD-11).
- The largest intermediate value is the percentage product: amount × basis points ≤ 10^8 × 10^4 = 10^12. That is far below `Number.MAX_SAFE_INTEGER` (≈ 9 × 10^15), so plain JavaScript integers are exact. No `BigInt` is needed in the domain.
- Each row's amount fits in a PostgreSQL `INTEGER` (max 2,147,483,647).

**Aggregates:**
- PostgreSQL returns `SUM` over integers as `bigint`, which Prisma surfaces as JavaScript `BigInt` [V].
- The infrastructure layer converts it to `number` after asserting `Number.isSafeInteger`. If the check fails, it throws and logs `AGGREGATE_OUT_OF_RANGE`.
- `BigInt` never crosses into the application layer, the UI or any JSON response.

```ts
// Conceptual
type Paise = number & { readonly __brand: 'Paise' };   // a safe integer, may be negative for balances
function toPaise(n: number): Paise;                      // throws unless Number.isSafeInteger(n)
function parseRupeeInput(text: string): Result<Paise, 'INVALID_AMOUNT'>;
function formatINR(p: Paise): string;                    // 12345678 -> "₹1,23,456.78"
```

**Parsing user input** (`parseRupeeInput`):
1. Trim, then remove grouping commas.
2. The text must match `^\d{1,7}(\.\d{1,2})?$`. This rejects negatives, exponents and more than two decimals.
3. The result is rupees × 100 + paise, where paise is padded to two digits ("12.5" means 1250).

**Formatting** (`formatINR`):
1. Split the absolute value into whole rupees, `(abs - abs % 100) / 100`, and paise, `abs % 100`.
2. Format the rupees with `Intl.NumberFormat('en-IN')` as an integer.
3. Append `.` and the two-digit paise, and prefix `₹`. 1,00,000 grouping comes from `en-IN`.
4. **Signs:** the UI expresses sign in words ("you owe", "owes you"), not with a minus sign alone ([§9.6](#96-accessibility)).

### 6.2 Financial invariants

Every invariant has an ID. Tests ([§14](#14-testing-strategy)) cite these IDs.

| ID | Invariant |
|---|---|
| INV-1 | All monetary values are safe integers in paise. No floating-point value ever represents money |
| INV-2 | For every non-deleted expense, archived or not, the sum of its shares equals its amount |
| INV-3 | Every expense amount is > 0, every share is ≥ 1 paisa (A-2), and every settlement amount is > 0 |
| INV-4 | For every group, the sum of all members' net balances is exactly 0 |
| INV-5 | For `PERCENTAGE` splits, basis points total exactly 10,000 and each is > 0 |
| INV-6 | Split computation is deterministic and independent of the order in which participants are supplied |
| INV-7 | At write time, the payer, every participant and both settlement parties are active members of the group |
| INV-8 | A settlement row is never deleted. Only its void fields may change, once, from empty to set, and its archive fields, while it is not voided. An archived settlement cannot be voided |
| INV-9 | Audit events are append-only. Every financial mutation writes exactly one audit event in the same transaction. Clear all is the exception: it writes one per expense deleted and settlement voided |
| INV-10 | Balances are a pure function of the ledger. Recomputing from scratch always gives the displayed values |
| INV-11 | An edit never changes a former member's paid amount or share on that expense |
| INV-12 | Settlements never appear in spending analytics. For the same filter: total spending = Σ paid over members = Σ shares over members |
| INV-13 | A write based on version v of an expense succeeds only if the stored version is still v |

### 6.3 Split algorithms

**What is stored:** the split method, the user's inputs (exact paise or basis points), and the final share of every participant. The inputs let the edit form show exactly what the user entered. The shares make the ledger independent of the algorithm.

#### 6.3.1 Equal split

```text
splitEqual(amount, participants):
  require participants.length >= 1 and amount >= participants.length    # A-2
  ordered   = participants sorted by userId ascending                     # A-1, INV-6
  n         = ordered.length
  base      = (amount - amount % n) / n
  remainder = amount % n                                                  # 0 <= remainder < n
  share[ordered[i]] = base + (i < remainder ? 1 : 0)
```

**Example:** ₹1,000.00 = 100,000 paise among Asha, Bharat and Chitra. User ids sort in that order in every example in this document.

| Participant | Share (paise) | Share (₹) |
|---|---:|---:|
| Asha | 33,334 | 333.34 |
| Bharat | 33,333 | 333.33 |
| Chitra | 33,333 | 333.33 |
| **Total** | **100,000** | **1,000.00** |

#### 6.3.2 Exact split

```text
splitExact(amount, inputs):            # inputs: participant -> paise
  require every input >= 1
  require Σ inputs == amount           # else SPLIT_SUM_MISMATCH with difference = amount − Σ
  share = inputs
```

**Example:** ₹1,000.00 split as ₹400.00 / ₹350.00 / ₹250.00 is valid. ₹400.00 / ₹350.00 / ₹249.99 fails with `SPLIT_SUM_MISMATCH`, difference ₹0.01.

The form shows a live "₹X left to assign" or "₹X over" indicator. The server check is still authoritative.

#### 6.3.3 Percentage split (largest remainder)

```text
splitPercentage(amount, bp):           # bp: participant -> basis points
  require every bp >= 1 and Σ bp == 10_000      # else PERCENT_TOTAL_INVALID
  for each p:
    q[p]    = amount * bp[p]                     # <= 10^12, exact
    base[p] = (q[p] - q[p] % 10_000) / 10_000
    frac[p] = q[p] % 10_000
  remainder = amount − Σ base                    # 0 <= remainder < number of participants
  order participants by frac desc, then userId asc
  the first `remainder` participants get base + 1
  require every share >= 1                        # A-2
```

**Example:** ₹999.99 = 99,999 paise at 33.33% / 33.33% / 33.34%.

| Participant | bp | q = amount × bp | base | frac | +1? | Share |
|---|---:|---:|---:|---:|:-:|---:|
| Asha | 3,333 | 333,296,667 | 33,329 | 6,667 | yes | ₹333.30 |
| Bharat | 3,333 | 333,296,667 | 33,329 | 6,667 | yes | ₹333.30 |
| Chitra | 3,334 | 333,396,666 | 33,339 | 6,666 | no | ₹333.39 |
| **Total** | **10,000** | | **99,997** | | **2** | **₹999.99** |

### 6.4 Ledger and balance computation

Balances are derived, never stored [C-9]. One pure domain function computes everything from the group's live ledger.

At 5–20 users, loading a group's live expenses, splits and settlements and computing in TypeScript is fast. It also keeps the logic in one testable place. If a group ever exceeds about 20,000 ledger rows, move net balances to a SQL aggregate, keeping this function as the test oracle.

```text
computeLedger(expenses, settlements):           # live expenses, live settlements
  net  = map member -> 0
  owes = map (debtor, creditor) -> 0              # directed gross amounts

  for e in expenses:
    net[e.payer] += e.amount
    for s in e.splits:
      net[s.user] -= s.share
      if s.user != e.payer: owes[s.user, e.payer] += s.share

  for t in settlements:
    net[t.from] += t.amount                      # paying back raises the payer's net
    net[t.to]   -= t.amount
    owes[t.to, t.from] += t.amount               # repayment offsets the debt from -> to

  pair(a, b) = owes[a, b] − owes[b, a]           # > 0 means a owes b
  assert Σ net == 0                              # INV-4
  return { net, pair, suggestions: suggestSettlements(net) }
```

**Sign convention:** a positive net means the member is owed money. A negative net means the member owes.

**One definition of live:** every query that feeds the ledger or analytics uses the same filter. Expenses: `deleted_at IS NULL AND archived_at IS NULL`. Settlements: `voided_at IS NULL AND archived_at IS NULL`. The filter is defined once in code and never retyped.

### 6.5 Worked example: "Goa Trip"

Members: Asha, Bharat, Chitra and Dev, all active.

| # | Expense | Payer | Method | Shares |
|---|---|---|---|---|
| E1 | Dinner ₹1,000.00 | Asha | Equal: Asha, Bharat, Chitra | Asha 333.34, Bharat 333.33, Chitra 333.33 |
| E2 | Stay ₹3,000.00 | Bharat | Percentage: 25% each of four | 750.00 each |
| E3 | Cab ₹600.00 | Chitra | Exact: Asha 100.00, Dev 500.00 | Chitra is not a participant (A-4) |

**Net balances (₹):**

| Member | Paid | Shares | Net | Meaning |
|---|---:|---:|---:|---|
| Asha | 1,000.00 | 1,183.34 | −183.34 | owes ₹183.34 |
| Bharat | 3,000.00 | 1,083.33 | +1,916.67 | is owed ₹1,916.67 |
| Chitra | 600.00 | 1,083.33 | −483.33 | owes ₹483.33 |
| Dev | 0.00 | 1,250.00 | −1,250.00 | owes ₹1,250.00 |
| **Total** | **4,600.00** | **4,600.00** | **0.00** | INV-4, INV-12 |

**Pair balances (₹):**

| Pair | Direct debts | Result |
|---|---|---|
| Asha – Bharat | Asha→Bharat 750.00, Bharat→Asha 333.33 | Asha owes Bharat **416.67** |
| Asha – Chitra | Chitra→Asha 333.33, Asha→Chitra 100.00 | Chitra owes Asha **233.33** |
| Bharat – Chitra | Chitra→Bharat 750.00 | Chitra owes Bharat **750.00** |
| Bharat – Dev | Dev→Bharat 750.00 | Dev owes Bharat **750.00** |
| Chitra – Dev | Dev→Chitra 500.00 | Dev owes Chitra **500.00** |

Settling pair by pair takes 5 transfers. The suggestions below take 3.

### 6.6 Settlement suggestions (greedy minimum cash flow)

```text
suggestSettlements(net):
  creditors = members with net > 0;  debtors = members with net < 0
  while creditors and debtors not empty:
    c = creditor with the largest net (ties: lowest userId)
    d = debtor with the largest |net| (ties: lowest userId)
    x = min(net[c], |net[d]|)
    emit "d pays c x";  net[c] -= x;  net[d] += x
    remove anyone whose net reached 0
```

**Goa Trip suggestions:**
1. Dev pays Bharat ₹1,250.00.
2. Chitra pays Bharat ₹483.33.
3. Asha pays Bharat ₹183.34.

**Not always minimal [C-10].** The greedy method produces at most n − 1 transfers, but not always the fewest. Finding the true minimum is NP-hard in general.

Counter-example: nets A +₹400, B +₹300, C +₹200, D −₹400, E −₹500.

| | Transfers | Count |
|---|---|---:|
| Greedy | E→A 400; D→B 300; D→C 100; E→C 100 | 4 |
| Optimal | D→A 400; E→B 300; E→C 200 | 3 |

The UI calls these "suggested", never "optimal".

### 6.7 Settlements

**Recording rules:**
- Payer ≠ payee. Both are active members (INV-7). The amount is ≥ 1 paisa.
- Who may record: `canRecordSettlement` (OD-6).
- Amount cap (`validateSettlement`, OD-5):
  - **Option (a), recommended:** the payer's net must be < 0, the payee's net > 0, and amount ≤ min(|payer net|, payee net). Every suggestion is then recordable.
  - **Option (b):** amount ≤ pair(payer, payee).
- The cap is checked inside the locked transaction against freshly computed balances ([§11.4](#114-the-financial-mutation-pipeline)).

**Duplicate protection:**
- **Hard:** each settlement form instance generates a UUID idempotency key. A second submission with the same key returns the original settlement and creates nothing. This is enforced by a unique constraint ([§12.8](#128-settlement)).
- **Soft (A-11):** the same payer, payee and amount within 10 minutes needs explicit confirmation.

**Partial settlement example (Goa Trip):** Dev pays Bharat ₹500.00 of the suggested ₹1,250.00.
- New nets: Dev −750.00, Bharat +1,416.67, Asha −183.34, Chitra −483.33.
- New suggestions: Dev→Bharat ₹750.00, Chitra→Bharat ₹483.33, Asha→Bharat ₹183.34.

**Void (only if OD-7 allows it):**
- Sets `voided_at`, `voided_by` and `void_reason` once.
- The settlement drops out of the ledger, its effect reverses, and an audit event records it.
- A voided settlement stays visible in history, struck through.
- An archived settlement cannot be voided. Restore it first.

### 6.8 Why OD-1 and OD-5 are coupled

Suppose the Goa Trip group follows the three suggestions in [§6.6](#66-settlement-suggestions-greedy-minimum-cash-flow). Every net balance becomes 0, but pair balances do not:

| Pair | After the three suggested settlements |
|---|---|
| Bharat – Dev | Bharat owes Dev ₹500.00 (Dev paid ₹1,250.00 against ₹750.00 owed) |
| Chitra – Dev | Dev owes Chitra ₹500.00 |
| Bharat – Chitra | Chitra owes Bharat ₹266.67 |
| Asha – Bharat | Asha owes Bharat ₹233.33 |
| Asha – Chitra | Chitra owes Asha ₹233.33 |

These cancel out per person, which is exactly what "simplified" settlement means.

**Consequences:**
- Under OD-1 option (b) (every pair must be zero), nobody could ever leave after following Billo's own suggestions. So OD-1(b) is only workable with OD-5(b).
- Under the recommended pair OD-5(a) + OD-1(a):
  - **"Who owes whom"** is the suggestions list, the primary display.
  - **Pair balances** are an explanatory "direct history between you" view. They are labelled so they are not read as outstanding debts once everyone's net is zero.

### 6.9 Archive, restore and clear

Decided in [DR-009](../decisions/DR-009-bulk-expense-actions.md) (C-26).

| Action | Who | Allowed when | Effect | Reversible |
|---|---|---|---|---|
| **Archive all** | Any active member | At least one live expense | Every live expense and live settlement gets `archived_at` and `archived_by` | Yes |
| **Restore all** | Any active member | Any archived expense or settlement exists | Every archived expense and settlement becomes live again | Yes |
| **Restore one** | Any active member | The expense is archived | That expense becomes live. Settlements stay archived (A-17) | Yes |
| **Clear all** | Owner (`canClearGroup`) | Every net balance is 0 and at least one live expense | Live expenses soft-deleted, live settlements voided | No |
| **Reset settlements** | Owner (`canClearGroup`) | No expenses remain, active or archived, and a live settlement exists | Live settlements voided | No |

**Why settlements move with expenses.** Asha pays ₹1,000.00, split equally with Bharat, and Bharat repays ₹500.00. Both nets are 0.

| State | Asha | Bharat |
|---|---:|---:|
| Before archiving | 0.00 | 0.00 |
| Expense archived, settlement left live (**wrong**) | −500.00 | +500.00 |
| Both archived (**correct**) | 0.00 | 0.00 |
| Restore one: expense live, settlement archived | +500.00 | −500.00 |
| Restore all | 0.00 | 0.00 |

```text
ArchiveAll(actor, groupId):                       # inside runFinancialMutation (§11.4)
  E = live expenses; S = live settlements
  require E is not empty                          else VALIDATION_FAILED
  moved = computeLedger(E, S).net
  require moved[m] == 0 for every non-active m    else FORMER_MEMBER_AFFECTED
  set archived_at, archived_by on E and S; version + 1 on E
  audit EXPENSES_ARCHIVED { expenseIds, settlementIds }

RestoreAll(actor, groupId):  the same steps over archived, non-deleted, non-voided rows
RestoreOne(actor, expenseId): the same steps with E = { expense }, S = { }

ClearAll(actor, groupId, expectedCounts):
  require canClearGroup(actor)                    else FORBIDDEN
  require counts of live rows == expectedCounts   else STALE_VERSION
  if live expenses exist:
    require every net == 0                        else OUTSTANDING_BALANCE
  else:
    require no archived expenses                  else VALIDATION_FAILED
    require net[m] == 0 for every non-active m    else FORMER_MEMBER_AFFECTED
  soft-delete live expenses; void live settlements
  require every net == 0                          else ROLLBACK
  audit one event per record
```

**Rules:**
- An archived expense cannot be edited or deleted. Restore it first.
- While an open debt is archived, the members involved have a net of 0 and may leave the group. Restoring that debt is then refused until they rejoin.
- All checks happen before the first write. The final check rolls the transaction back.

**Screen rules:**
- Every dialog shows whole-group numbers, never filtered ones.
- Archive all names the open amount being set aside, if any.
- Restore one shows the balance change and asks for confirmation.
- Clear all says that it cannot be undone, shows how many expenses and settlements are affected, and requires typing the group name. Only the owner sees it.

---

## 7. Editing expenses after settlements

### 7.1 Principles [C-3]

1. Expenses stay editable after settlements, subject to `canEditExpense` (OD-2).
2. Settlements are immutable and are never adjusted by an edit (INV-8).
3. Balances are recomputed from the ledger (INV-10). Any overpayment shows up as a credit, and any shortfall as a reopened debt. Both appear automatically and correctly.
4. Every edit writes one audit event holding:
   - the full before and after state of the expense and its splits,
   - the actor and the time,
   - the net-balance effect on every affected member.
5. Stale edits are rejected (INV-13). Concurrent financial writes in one group are serialised by a group lock.
6. Former members are protected (INV-11).

### 7.2 Algorithm: `UpdateExpense`

Delete follows the same steps, with "after" meaning "removed from the ledger".

```text
UpdateExpense(actor, expenseId, expectedVersion, input):
  BEGIN TRANSACTION
    group = SELECT ... FROM expense_group WHERE id = expense.group_id FOR UPDATE   # group lock
    require actor is ACTIVE member                         else NOT_A_MEMBER
    require group not archived                             else GROUP_ARCHIVED
    require canEditExpense(actor, expense, group)          else FORBIDDEN          # OD-2
    require expense.version == expectedVersion             else STALE_VERSION      # INV-13
    require expense not deleted                            else EXPENSE_DELETED
    require expense not archived                           else STALE_VERSION      # restore it first (§6.9)
    newShares = computeSplit(input)                        # domain; INV-2, INV-3, INV-5, INV-6
    require payer and participants in input are ACTIVE     else MEMBER_NOT_ACTIVE  # INV-7
    for each non-active member m on the old or new expense:
      require paidOn(old, m) == paidOn(new, m)
          and shareOn(old, m) == shareOn(new, m)           else FORMER_MEMBER_AFFECTED   # INV-11
    before = computeLedger(current ledger)
    write the expense (version + 1), replace its splits
    after  = computeLedger(updated ledger)
    require Σ after.net == 0                               else ROLLBACK (internal error)  # INV-4
    insert audit_event(EXPENSE_UPDATED, before: old expense + splits,
                       after: new expense + splits,
                       effects: { netDelta: after.net − before.net, per member, non-zero only })
  COMMIT
  return { expense, effects }
```

**Why lock the group row:** every financial mutation in a group takes the same lock (expense create, update and delete; archive, restore and clear; settlement create and void; leave; remove). A settlement cap check and a concurrent edit therefore cannot interleave. At 5–20 users, contention is negligible.

```mermaid
sequenceDiagram
    actor U as Member
    participant SA as Server Action
    participant UC as UpdateExpense use case
    participant D as Domain (pure)
    participant DB as PostgreSQL
    U->>SA: submit edit (expenseId, version, input)
    SA->>SA: Zod-validate input shape
    SA->>UC: execute(actor, command)
    UC->>DB: BEGIN; lock group row (FOR UPDATE)
    UC->>DB: load membership, expense, ledger
    UC->>D: authorize, computeSplit, former-member rule
    D-->>UC: shares or error
    UC->>D: computeLedger(before), computeLedger(after)
    UC->>DB: update expense (version+1), replace splits, insert audit_event
    UC->>DB: COMMIT
    UC-->>SA: Result { expense, effects }
    SA-->>U: updated view and effect summary
```

### 7.3 Effects in the UI

- **Before saving:** the edit form shows a preview of the effects ("This edit changes balances: Bharat +₹200.00, Asha −₹200.00"). It is computed with the same pure domain functions on the client. The preview is informational, and the server result is authoritative [A].
- **After saving:**
  - the activity feed shows the edit with its effects;
  - the expense carries an "Edited" badge linking to its history;
  - if a settlement exists between affected members after the expense date, a note explains: "Settlements stay as recorded. Balances have been recalculated."

### 7.4 Worked examples

All examples start from a two-member group: Asha and Bharat.

**Baseline:**
1. E1: Asha pays ₹1,000.00 for lunch, split equally. Bharat's share is ₹500.00.
2. S1: Bharat pays Asha ₹500.00 (settlement).
3. Nets are now Asha 0, Bharat 0.

| # | Edit to E1 | Resulting nets | Meaning | Audit effects |
|---|---|---|---|---|
| X1 | Amount corrected to ₹600.00, still equal (300/300) | Asha −200, Bharat +200 | Bharat overpaid: **Asha owes Bharat ₹200.00** (credit) | Asha −200.00, Bharat +200.00 |
| X2 | Amount corrected to ₹1,400.00, equal (700/700) | Asha +200, Bharat −200 | Debt **reopened**: Bharat owes Asha ₹200.00 | Asha +200.00, Bharat −200.00 |
| X3 | Payer changed from Asha to Bharat, ₹1,000.00 equal | Asha −1,000, Bharat +1,000 | Bharat both paid the bill and repaid Asha: **Asha owes Bharat ₹1,000.00** | Asha −1,000.00, Bharat +1,000.00 |
| X4 | E1 deleted | Asha −500, Bharat +500 | Bharat's settlement now has nothing to offset: **Asha owes Bharat ₹500.00** | Asha −500.00, Bharat +500.00 |

In every case S1 is unchanged. The new position is what the ledger now implies.

**X5: former member.** Chitra was a participant in E2 (₹900.00, equal three ways) and later left with a net of 0.
- An edit that changes E2's description or category is allowed.
- An edit that changes the amount, and so Chitra's share, is rejected with `FORMER_MEMBER_AFFECTED`. The message explains that Chitra has left and her share cannot change.
- Why: allowing it would give a departed member a balance, which breaks C-2.
- The owner's path: invite Chitra back, make the edit, and settle.

**X6: concurrent edits.** Asha and Bharat both open E1 at version 3.
- Asha saves first, and E1 becomes version 4.
- Bharat's save carries version 3 and fails with `STALE_VERSION`.
- The form reloads the current values and shows what changed. Nothing is merged silently.

### 7.5 What is never allowed

- Editing or deleting a settlement in place (only void, if OD-7 allows it).
- Moving an expense to another group.
- Editing any expense in an archived group.
- Writing an expense, split or settlement without its audit event in the same transaction.

---

## 8. Analytics definitions

**Scope:**
- Spending figures cover live expenses only: not deleted and not archived. Settlements are never spending (C-1, FR-SET-7, INV-12).
- Date filters apply to `expense_date`, inclusive at both ends. It is already an Asia/Kolkata calendar date, so grouping needs no timezone conversion.
- Balances are all-time and ignore date filters (A-14).
- At this scale, analytics run as SQL aggregates on demand, with no caching or pre-computation [C]. The indexes in [§12](#12-database-design) cover them.

### 8.1 Measures

| ID | Measure | Definition |
|---|---|---|
| FR-ANA-1 | Total group spending | Σ `expense.amount_paise` for the group within the range |
| FR-ANA-2 | Monthly trend | The same sum grouped by `date_trunc('month', expense_date)`. Months with no expenses show 0 |
| FR-ANA-3 | Category breakdown | The same sum grouped by `category` |
| FR-ANA-4 | **Personally paid** | Σ `expense.amount_paise` where `payer = member` |
| FR-ANA-5 | **Assigned share** | Σ `expense_split.share_paise` where `user = member` |
| FR-ANA-6 | Group-wise spending | Total spending per group, and the viewer's share per group, across groups the viewer can see (OD-9) |
| FR-ANA-7 | Outstanding balances | Current net per member from `computeLedger`. Personal view: the viewer's net per group, plus a cross-group total labelled for information only, because settlements happen per group |
| FR-ANA-8 | Date range | Presets: this month, last month, last 3 months, this year, all time. Plus custom start and end dates |

**Paid and share are different metrics and must never be merged [C-1].** Example (C-1): a person pays ₹1,000 for a group dinner, and their share is ₹250.
- Personally paid: ₹1,000.
- Assigned share: ₹250.
- Labels: **"Paid"** (money that left your pocket) and **"Your share"** (what you consumed). Never just "Spent".

### 8.2 Goa Trip analytics (all time)

| Member | Paid | Your share | Difference (paid − share) |
|---|---:|---:|---:|
| Asha | ₹1,000.00 | ₹1,183.34 | −₹183.34 |
| Bharat | ₹3,000.00 | ₹1,083.33 | +₹1,916.67 |
| Chitra | ₹600.00 | ₹1,083.33 | −₹483.33 |
| Dev | ₹0.00 | ₹1,250.00 | −₹1,250.00 |
| **Total** | **₹4,600.00** | **₹4,600.00** | **₹0.00** |

- **Categories:** Food & drinks ₹1,000.00; Stay ₹3,000.00; Transport ₹600.00.
- **Totals:** total group spending ₹4,600.00. Settlements recorded later do not change any figure in this table.
- **The difference column** equals the net balance only before any settlements. It is not the outstanding balance, so analytics labels it "paid minus share".

### 8.3 Analytics acceptance criteria

- For any filter: total spending = Σ paid = Σ shares (INV-12). This is asserted in tests.
- Recording, voiding or deleting a settlement changes no spending figure.
- An expense dated 31 March appears in March, whatever the server's timezone.

---

## 9. UI/UX and brand

### 9.1 Brand

**Personality:** a friend who is good with money. Warm, quick and a little playful, never smug. Billo does the maths so friends don't have to argue about it.

**Voice and microcopy [A]:**

| Situation | Copy |
|---|---|
| Empty group | "No expenses yet. Add the first one and Billo will do the maths." |
| Split does not add up | "That doesn't add up: ₹12.50 is still unassigned." |
| Everyone settled | "All square. Nobody owes anybody in Goa Trip." |
| Leave blocked | "You can't leave yet: you owe ₹183.34 in this group. Settle up first." |
| Stale edit | "Someone changed this expense while you were editing. Here is the latest version." |

**Copy rules:**
- Never joke in an error about money.
- Name people and amounts.
- Say what to do next.

**Brand assets** (`assets/branding/`, to be designed):
- Wordmark "billo" in lowercase.
- A simple mark that works at 16 px.
- Fixed brand colours ([§10.2](#102-brand-versus-user-palette)).

**Typography (provisional) [A][V]:**
- A characterful display face for headings and the wordmark, for example *Bricolage Grotesque*.
- A highly legible UI face with tabular figures, for example *Inter*.
- Both must be SIL OFL licensed and loaded through `next/font`. Verify the licences before use.
- Every monetary amount uses tabular numerals (`font-variant-numeric: tabular-nums`) so columns align.

| Style | Size / line height | Use |
|---|---|---|
| Display | 32 / 40 | Hero amounts ("You are owed ₹1,916.67") |
| H1 | 24 / 32 | Page titles |
| H2 | 20 / 28 | Section titles |
| Body | 16 / 24 | Default. Inputs are never smaller than 16 px, which prevents zoom-on-focus on iOS |
| Small | 14 / 20 | Secondary text |
| Caption | 12 / 16 | Timestamps, chart labels |

**Shape and spacing:**
- **Spacing:** a 4 px base scale (4, 8, 12, 16, 24, 32, 48).
- **Corner radius:** 8 px for inputs, 16 px for cards, 24 px for sheets and dialogs, fully rounded for chips and the floating action button.
- **Icons:** one rounded icon set throughout, such as Material Symbols Rounded (Apache-2.0) [V].

### 9.2 Visual language and glass rules

Glass is a seasoning, not the meal [C].

| Use glass for | Never use glass for |
|---|---|
| The top app bar and bottom navigation | Forms and inputs |
| Summary cards on the dashboard hero area | Long lists, tables and expense rows |
| Floating action button surround | Dialog and sheet *content* (only their scrim edge) |
| Palette preview frames | Anything showing more than about 3 lines of body text |

**Rules:**
- **Blur:** 12–20 px (token `effect.glass.blur`).
- **Layer count:** at most two blurred layers visible at once.
- **Animation:** never animate the blur radius.
- **Contrast over a controlled backdrop:** glass over the app's own background gradient must give text ≥ 4.5:1 against the composited colour, at both the lightest and darkest gradient stops ([§10.7.8](#1078-gradients-and-glass)).
- **Contrast over moving content:** glass over arbitrary scrolling content (sticky bars) uses a fill opacity of at least 85%, so text contrast holds whatever passes beneath.
- **Fallbacks:** without `backdrop-filter` support, or with `prefers-reduced-transparency: reduce` [V], glass becomes an opaque `surface.raised`.

### 9.3 Layout and navigation

| Test width | MUI breakpoint | Navigation | Layout |
|---|---|---|---|
| 360, 390 | xs (< 600) | Bottom navigation (Home, Groups, Activity, Profile) and a centred "Add expense" FAB | Single column. Sheets and dialogs full-screen. Lists as cards |
| 768 | sm (600–899) | Navigation rail with labels | Single wide column. Dashboard cards in 2 columns. Dialogs centred, max 560 px |
| 1024 | md (900–1199) | Navigation rail | Group detail: expense list with a balances side panel |
| 1440 | lg (1200–1535) | Permanent sidebar (256 px) | Content max width 1200 px. Dashboard in 3 columns |
| 1920 | xl (≥ 1536) | Permanent sidebar | Content max width 1440 px, centred. An activity panel appears on the dashboard. Text lines never exceed about 80 characters |

**Adaptation rules (no shrunken desktop):**
- **Tables** become card lists below md.
- **Charts** stack below md at a fixed height of 240 px, with the legend below the chart.
- **Tooltips** open on tap on touch devices.
- **Multi-step flows** become full-screen sheets on xs.
- **Touch targets** are at least 44 × 44 px on touch devices. WCAG 2.2 requires 24 × 24 px; Billo exceeds it.

### 9.4 Screens

| Screen | Purpose and key content |
|---|---|
| Sign in / Sign up | Fixed brand palette. Sign-up works only from an invitation (C-18); opened directly, it explains that Billo is invite-only |
| Invitation landing `/invite/[token]` | Group name, inviter, Accept / Decline. Clear errors for expired, revoked or used links |
| Dashboard | "Your position" hero: owed and owing across groups, each group's net. Group cards. Recent activity. This month's share mini-chart. Quick add |
| Groups | List of groups with net per group. Create group. Archived groups in a collapsed section |
| Group detail | Tabs: **Expenses** (grouped by month, filters), **Balances** (nets, suggestions, direct history per §6.8), **Analytics**, **Members** (invite, roles, leave), **Activity** (audit feed). md and wider: expenses with a balances side panel |
| Add / edit expense | See the flow below |
| Settle up | Starts from a suggestion or from a member. Payer, payee and amount are prefilled. The amount can be lowered for a partial payment. Confirm |
| Analytics | Date-range picker, total spending, monthly trend, categories, paid versus share per member, group-wise spending |
| Expense history | Timeline of revisions with field differences and balance effects |
| Profile → Appearance | Theme mode, palette list (built-in and custom), palette editor ([§10.9](#109-palette-editor)) |

**Add / edit expense flow:**
1. Amount: large input with ₹ prefix, `inputmode="decimal"`, Indian grouping applied as the user types.
2. Description.
3. Payer, defaulting to the current user.
4. Date, defaulting to today in Asia/Kolkata.
5. Category chips.
6. Participants, defaulting to all active members.
7. Split method: segmented control **Equal | Exact | %**.
8. Per-participant rows with live computed shares and a remaining or over indicator.
9. Effect preview when editing ([§7.3](#73-effects-in-the-ui)).
10. Save. It is disabled until the split is valid, and the server validates again anyway.

**Mobile sketches (xs):**

```text
┌──────────────────────────────┐   ┌──────────────────────────────┐
│ billo                    (A) │   │ ← Goa Trip              ⋮    │
│ ┌──────────────────────────┐ │   │ Expenses Balances Analytics… │
│ │ You are owed             │ │   │ ┌──────────────────────────┐ │
│ │ ₹1,916.67   (glass card) │ │   │ │ Suggested                │ │
│ │ in 2 groups              │ │   │ │ Dev → Bharat   ₹1,250.00 │ │
│ └──────────────────────────┘ │   │ │ Chitra → Bharat  ₹483.33 │ │
│ Groups                       │   │ │ Asha → Bharat    ₹183.34 │ │
│ ┌ Goa Trip   owed ₹1,916.67 ┐│   │ │ [Settle up]              │ │
│ └ Flat       you owe ₹420.00┘│   │ └──────────────────────────┘ │
│ Recent activity …            │   │ Members: net balances …      │
├──────────────────────────────┤   ├──────────────────────────────┤
│ Home  Groups (+) Activity  Me│   │ Home  Groups (+) Activity  Me│
└──────────────────────────────┘   └──────────────────────────────┘
```

### 9.5 Empty, loading and error states

| State | Rule | Example |
|---|---|---|
| Empty | Explain, then offer the next action | Balances tab, no expenses: "Nothing to settle yet." plus [Add expense] |
| Loading | Skeletons in the final layout shape. No layout shift. Spinner only inside buttons that were pressed | Expense list skeleton rows |
| Field error | Inline, next to the field, naming the problem and the fix | "Percentages add up to 99.99%. Add 0.01% to someone." |
| Action error | Banner or snackbar with the reason and a retry where retry is safe | `STALE_VERSION`: reload the latest values. Network failure on settlement: "Not saved. Try again." (safe because of the idempotency key) |
| Forbidden / not found | One page that does not reveal whether a group exists | "This group isn't available to you." |
| Offline [A] | Banner "You're offline." Financial actions disabled | — |

### 9.6 Accessibility

Target: WCAG 2.2 AA (A-15).

- **Contrast:** text ≥ 4.5:1 (large text ≥ 3:1). UI component boundaries, focus indicators and chart marks ≥ 3:1. The theme engine enforces this in both modes ([§10.7.4](#1074-contrast-calculation-and-enforcement)).
- **Never colour alone:**
  - Balances read "owes you ₹500.00" or "you owe ₹500.00", with an icon.
  - Status messages carry an icon and text.
  - Charts carry labels or values.
- **Keyboard:** every action is reachable, focus order follows the visual order, and the focus ring is always visible (`action.focusRing`).
- **Screen readers:**
  - Amounts are announced with their meaning ("Asha owes you ₹183.34").
  - Live split totals use a polite live region.
  - Each chart has an accessible summary and a "view as table" alternative.
- **Motion:** `prefers-reduced-motion` is honoured ([§9.7](#97-motion)).
- **Forms:** visible labels, no placeholder-only labels, and errors linked with `aria-describedby`.
- **Zoom:** layouts reflow at 400% zoom (320 CSS px) without two-dimensional scrolling, except for charts.

### 9.7 Motion

Motion is restrained: it explains change and never decorates [C]. It is implemented with Motion, loaded lazily (feature bundles) [V].

| Element | Motion | Duration |
|---|---|---|
| List insert / remove | Fade and 8 px slide | 180 ms |
| Sheets and dialogs | Slide up (xs) or fade and scale 0.98→1 | 220 ms, ease-out |
| Tab and page change | Cross-fade | 120 ms |
| Balance amount change | Count to the new value | ≤ 400 ms |
| Settle-up success | Check-mark draw | 300 ms |

**Rules:**
- Animate only `transform` and `opacity`. Never animate `backdrop-filter`, layout or box-shadow.
- **Reduced motion:** every duration becomes 0 except opacity fades of ≤ 120 ms. Count-up is disabled.

### 9.8 Responsive test matrix

Every screen in [§9.4](#94-screens) is checked at 360, 390, 768, 1024, 1440 and 1920 px:

- in light and dark mode,
- with at least two built-in palettes,
- with long names, large amounts (₹10,00,000.00) and 20 members.

Automated: Playwright screenshots at each width for key screens ([§14.4](#144-end-to-end-and-visual)). Manual: one real Android phone and one iPhone before release.

---

## 10. Theme engine (configurable multi-colour)

> **Five is the initial configuration, not an architectural limit.** Billo v1 ships with **N = 5 seed colours per palette**. The seed count is one configuration value. Changing it to 3, 10 or another supported number must not require changes to UI components, colour references or the engine's structure.

### 10.1 Goals

1. A palette is a coordinated set of N user-chosen seeds. **Every seed meaningfully shapes the interface**, not one accent plus decoration.
2. Each palette generates two designed schemes, **light** and **dark**. Dark is not an inversion of light.
3. Components consume **semantic tokens** only. Seeds and their count are invisible to components.
4. Accessibility (contrast, distinguishable status colours, chart distinctness) is enforced by the engine, not left to the user's luck.
5. **The user's colours are never silently replaced.** Every adjustment is explained and previewed.
6. Only seeds and preferences are persisted. Tokens are regenerated.

### 10.2 Brand versus user palette

- **Brand colours are fixed.** The Billo logo, wordmark, favicon, app icon and signed-out screens (sign-in, sign-up, invitation landing) use fixed `brand.*` tokens. They never change with a user's palette.
- **The default palette is a separate thing.** "Billo" is a built-in palette for the signed-in app. It is not the brand colours.

### 10.3 Configuration

**Location:** the seed count is configured in exactly one module, conceptually `src/theme/config.ts`. Everything else reads it from there.

```ts
// Conceptual
export type SeedRole =
  | 'primary' | 'neutral' | 'secondary' | 'tertiary' | 'neutralVariant'
  | `accent${number}`;                     // accent1 … only used when N > 5

/** Stable, ordered role list. The first N entries are the seed roles for a count of N. */
export const ROLE_PRIORITY: readonly SeedRole[] = [
  'primary', 'neutral', 'secondary', 'tertiary', 'neutralVariant',
  'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'accent7',
];

export type ThemeConfiguration = {
  seedColorCount: number;   // v1: 5
  configVersion: number;    // v1: 1. Bumped whenever seedColorCount or role rules change
  chartSeriesCount: number; // v1: 8 (see §10.7.7)
};

export const THEME_CONFIG: ThemeConfiguration = { seedColorCount: 5, configVersion: 1, chartSeriesCount: 8 };

export const seedRoles = (cfg = THEME_CONFIG) => ROLE_PRIORITY.slice(0, cfg.seedColorCount);
```

**Validation at start-up and in CI:**
- `3 ≤ seedColorCount ≤ ROLE_PRIORITY.length`.
- Every built-in palette has exactly `seedColorCount` seeds, whose roles equal `seedRoles()` in order.

The minimum is 3 because the core needs a primary, a neutral and a secondary.

**Why roles rather than positions:** a seed's identity is its role (`primary`, `neutral`, …), never `color1…color5`.
- Code, storage and migrations refer to roles, so the meaning of a stored colour survives any change in count.
- The order in `ROLE_PRIORITY` decides which roles exist for a given N:
  - **N = 3:** primary, neutral, secondary.
  - **N = 5:** primary, neutral, secondary, tertiary, neutralVariant.
  - **N = 10:** those five plus accent1–accent5.

### 10.4 Palette model

```ts
// Conceptual
type Seed = { role: SeedRole; hex: `#${string}`; origin: 'user' | 'derived' };
type Palette = {
  id: string;                    // 'builtin:<slug>' or 'custom:<uuid>'
  name: string;
  seeds: Seed[];                 // exactly seedColorCount entries, in seedRoles() order
  retiredSeeds: Seed[];          // roles no longer active, kept for restoration (§10.11)
  configVersion: number;         // configVersion the seeds were last normalised against
};
```

**Built-in palettes:**
- Code constants, read-only, versioned with the application.
- To customise one, the user duplicates it into a custom palette.

**Provisional v1 built-ins** (N = 5; final values are a design task):

| Palette | primary | neutral | secondary | tertiary | neutralVariant |
|---|---|---|---|---|---|
| Billo (default) | `#5B4BDB` indigo | `#F4F1EA` warm paper | `#1FA97A` mint | `#F2A541` marigold | `#4A4458` plum grey |
| Masala | `#C0392B` red | `#F5EBDD` cream | `#2E7D4F` green | `#C9A24B` muted gold | `#4E342E` deep brown |
| Monsoon | `#1E6FA8` blue | `#E9EEF2` mist | `#2A9D8F` teal | `#E9C46A` sand | `#3D4A57` slate |
| Lotus | `#D04F8A` pink | `#FBF0F4` blush | `#7A5BC7` violet | `#F29E6D` peach | `#5A4450` mauve |

Masala is deliberately included: its red primary sits close to the error hue and exercises [§10.7.5](#1075-status-colours).

**Custom palettes:**
- Stored per user (A-9), seeds as JSON ([§12.11](#1211-palette)).
- Validation (Zod and domain):
  - Exactly `seedColorCount` seeds.
  - Roles equal to `seedRoles()`.
  - Each `hex` matches `^#[0-9A-F]{6}$` (uppercase, no alpha).
  - Name 1–40 characters, unique per user, case-insensitive.

### 10.5 Role mapping

**Core roles:** every scheme has the five core roles (primary, secondary, tertiary, neutral, neutralVariant), whatever N is.
- A core role with no seed, which happens only when N < 5, is derived by a fixed rule (below).
- Derived core roles are generated at render time and never stored.

**Derivation rules** (used for missing core roles and for new seeds after a count increase):

| Role | Derived from |
|---|---|
| secondary | primary's hue, chroma ÷ 3 |
| tertiary | primary's hue + 60°, primary's chroma × 0.8 |
| neutralVariant | neutral's hue, chroma = min(neutral chroma + 8, 24) |
| accentK | primary's hue + K × 137.5° (golden angle), chroma = max(primary chroma, 36), tone 50 |

**Which seed drives which tokens (N = 5):**

| Token group | primary | neutral | secondary | tertiary | neutralVariant |
|---|:-:|:-:|:-:|:-:|:-:|
| Primary buttons, links, focus ring, selected navigation | ● | | | | |
| Secondary actions, chips, toggles, selection background | | | ● | | |
| Highlights, badges, FAB accent, illustrations, celebration | | | | ● | |
| Page background, surfaces, cards, glass tint, scrim | | ● | | | |
| Primary text | | ● | | | |
| Muted text, borders, dividers, input outlines, shadow tint | | | | | ● |
| Background and accent gradients | ● | | ● | ● | |
| Chart series 1–5 | ● | ● | ● | ● | ● |

**Count changes:**
- **N = 10:** accent1–accent5 drive chart series 6–10, category and avatar colours, and an extra gradient stop. Core tokens are unchanged.
- **N = 3:** tertiary and neutralVariant are derived. The matrix still holds, and every user seed still drives at least one core-UI group and one chart series.

**Making role order intuitive:** the palette editor labels slots by role, not number ([§10.9](#109-palette-editor)). It may *suggest* a reordering (for example, putting a pale cream into Base) but never reorders on its own.

### 10.6 Generation pipeline

```mermaid
flowchart LR
    A[Stored palette<br/>N seeds by role] --> B[normalizePalette<br/>to current config]
    B --> C[Validate hex,<br/>count, roles]
    C --> D[Convert to HCT]
    D --> E[Derive missing<br/>core roles]
    E --> F[Tonal palettes<br/>per role]
    F --> G1[Light tone table]
    F --> G2[Dark tone table]
    G1 --> H1[Contrast enforcement<br/>+ status + charts + glass]
    G2 --> H2[Contrast enforcement<br/>+ status + charts + glass]
    H1 --> I[ThemeTokens light]
    H2 --> J[ThemeTokens dark]
    I --> K[MUI theme with CSS variables<br/>colorSchemes: light, dark]
    J --> K
    H1 -.-> R[Adjustment report<br/>shown in editor]
    H2 -.-> R
```

```ts
// Conceptual
function generateTheme(palette: Palette, cfg = THEME_CONFIG): {
  light: ThemeTokens; dark: ThemeTokens; adjustments: Adjustment[]; warnings: PaletteWarning[];
};
type Adjustment = { token: string; scheme: 'light' | 'dark'; requested: string; used: string; reason: string };
```

**Properties:**
- Pure, deterministic and DOM-free. The same function runs on the server (first render) and in the browser (instant previews).
- Results are memoised by `hash(seeds, configVersion, ENGINE_VERSION)`.
- Changing the algorithm bumps `ENGINE_VERSION`. Because tokens are never stored, every user picks up the change on their next load.

### 10.7 Colour generation strategy

#### 10.7.1 Colour space

**Chosen: HCT** (hue, chroma, tone; Material 3) through `@material/material-color-utilities` (Apache-2.0) [V].

- **Tone** tracks perceived lightness (L\*). A tone difference of about 50 or more gives roughly 4.5:1 contrast, and about 40 or more gives 3:1. This makes contrast predictable while keeping hue and chroma, which is the palette's identity.
- **HSL was rejected.** Its lightness is not perceptual: yellow and blue at the same L look nothing alike.
- **OKLCH is a credible alternative.** It is used for distance checks and gradient interpolation (OKLab), but HCT supplies tonal palettes and the contrast heuristics out of the box.

#### 10.7.2 Processing an arbitrary seed

1. Normalise the hex value to uppercase `#RRGGBB`.
2. Convert to HCT, keeping hue H and chroma C. The seed's own tone is kept for `color.<role>.seed`.
3. Build a tonal palette T0…T100 from (H, C).
4. Neutral roles have their chroma capped to keep surfaces calm and readable [provisional constants]:
   - `neutral` ≤ 16 in light and ≤ 10 in dark.
   - `neutralVariant` ≤ 24.

   The cap is an *adjustment* and is reported ("Backgrounds use a softened version of your Base colour").
5. Accent roles keep their chroma for `main` and `container` tones. HCT clips chroma automatically where a hue cannot reach it at a given tone, and that clipping is also reported when it is noticeable.

#### 10.7.3 Light and dark tone tables

Accent roles R ∈ {primary, secondary, tertiary, accentK}, plus each status colour:

| Token | Light | Dark |
|---|---|---|
| `color.R.main` | R T40 | R T80 |
| `color.R.on` (text and icons on main) | R T100 | R T20 |
| `color.R.container` | R T90 | R T30 |
| `color.R.onContainer` | R T10 | R T90 |
| `color.R.seed` (exact seed, decorative only) | seed | seed |

Neutral roles:

| Token | Light | Dark |
|---|---|---|
| `color.surface.base` (page) | neutral T98 | neutral T6 |
| `color.surface.sunken` | neutral T94 | neutral T4 |
| `color.surface.raised` (cards) | neutral T100 | neutral T12 |
| `color.surface.overlay` (menus, dialogs, sheets) | neutral T100 | neutral T17 |
| `color.surface.inverse` (snackbars) | neutral T20 | neutral T90 |
| `color.text.primary` | neutral T10 | neutral T90 |
| `color.text.secondary` | neutralVariant T30 | neutralVariant T80 |
| `color.text.inverse` | neutral T95 | neutral T20 |
| `color.border.subtle` (dividers) | neutralVariant T90 | neutralVariant T25 |
| `color.border.default` | neutralVariant T80 | neutralVariant T30 |
| `color.border.strong` (input outlines, ≥ 3:1) | neutralVariant T50 | neutralVariant T60 |

**Why dark is designed, not inverted:**
- Surfaces sit at low tones and use **lower chroma**.
- Elevation is shown by **lighter surface tones** rather than shadows.
- Accents move to light tones (T80) on dark containers (T30).
- Chart series use tones around T75 instead of T50.
- Gradients and glass use lower opacity.
- The palette's identity (its hues) is preserved in both.

#### 10.7.4 Contrast calculation and enforcement

**Measure:** WCAG 2.x contrast ratio from relative luminance, (L1 + 0.05) / (L2 + 0.05). APCA is not used, because it is not yet a WCAG requirement.

**The contrast contract:** every pair below is checked in both schemes for every palette.

| Foreground | Background | Minimum |
|---|---|---|
| `text.primary`, `text.secondary` | every `surface.*` | 4.5 |
| `R.on` | `R.main` (all accent and status roles) | 4.5 |
| `R.onContainer` | `R.container` | 4.5 |
| `finance.owed`, `finance.owes` (text) | `surface.raised`, `surface.base` | 4.5 |
| `border.strong`, `action.focusRing` | `surface.base`, `surface.raised` | 3.0 |
| each `chart.series.k` | `surface.raised` | 3.0 |
| `text.primary` | `glass.fill` composited over the background gradient's extreme stops | 4.5 |

**Enforcement:** a deterministic tone search moves the foreground's tone, step by step, away from the background's luminance until the pair passes. Hue and chroma stay unchanged. Every move is recorded as an `Adjustment`. A pass is always reachable, because tones 0 and 100 contrast with any mid tone, so no palette can produce unreadable text.

#### 10.7.5 Status colours

Status colours are **fixed by Billo and never derived from the user's palette**, so success, error, warning and info can never collide with each other.

| Status | Hue | Chroma | Provisional |
|---|---:|---:|---|
| success | 145 | 48 | green |
| warning | 75 | 60 | amber |
| error | 25 | 70 | red |
| info | 255 | 44 | blue |

Each status colour uses the accent tone table ([§10.7.3](#1073-light-and-dark-tone-tables)), so it is designed for both modes.

**Finance aliases:**
- `finance.owed` → `status.success`. Positive: "owes you".
- `finance.owes` → `status.error`. Negative: "you owe".
- `finance.settled` → `text.secondary`.

**Conflict with the palette:**
- The engine computes the OKLab distance between each status `main` and each palette role's `main`.
- Below the threshold (0.08, provisional), the editor warns, for example: "Your primary red is close to Billo's error colour. Errors will always show an icon and a label."
- Billo does not repaint the user's primary.
- Status and finance indicators always carry an icon and text (§9.6). Destructive actions use `status.error` with an icon, never `primary`.

#### 10.7.6 Similar seed colours

- Any two seeds closer than OKLab ΔE 0.06 (provisional) produce a warning naming both roles, for example: "Secondary and Accent look almost the same. Charts will use stronger variations to tell them apart."
- Saving is still allowed (A-16).
- The chart generator compensates ([§10.7.7](#1077-charts)).

#### 10.7.7 Charts

- **Series count:** K = `chartSeriesCount` (8 in v1). Charts show at most K − 1 named series plus "Other".
- **Order:**
  1. One series per seed, in the order primary, secondary, tertiary, accent1…, neutralVariant, neutral.
  2. If K > N, extra series by golden-angle hue rotation from primary.
- **Tone and chroma:** tone T50 (light) or T75 (dark). Chroma is raised to at least 36 so neutral seeds produce visible series; this is reported as an adjustment.
- **Distinctness pass:** if two series are closer than OKLab ΔE 0.10 (provisional), the later one's tone alternates by ±12. If still too close, its hue rotates further.
- **Contrast:** each series ≥ 3:1 against `surface.raised`.
- **Not colour alone:** data labels or values, tooltips, a legend in series order, and a "view as table" option. Optionally, a deuteranopia and protanopia simulation check in tests.
- **Stable colours per chart:** within a chart, series are assigned by rank (largest first) so the most important data gets the strongest colour.

#### 10.7.8 Gradients and glass

**Gradients:**
- `gradient.background`: primary.container → tertiary.container → secondary.container, interpolated in OKLab to avoid muddy midpoints. 40% opacity in light and 25% in dark (provisional).
- `gradient.accent`: primary.main → tertiary.main, for hero cards and the FAB.

**Glass:**
- `glass.fill`: neutral T99 at 62% (light), neutral T10 at 55% (dark).
- `glass.border`: white at 45% (light), white at 8% (dark).
- `effect.glass.blur`: 16 px.
- Contrast over glass is checked against the *composited* colour at the gradient's lightest and darkest stops (§10.7.4).

#### 10.7.9 Adjustments are never silent

The user's stored seeds are **never** changed by the engine. Derived tokens may differ from a seed (tone for contrast, chroma for neutral or chart use). In every such case:

1. The exact seed stays visible in `color.<role>.seed`, used in gradients, the palette swatch and decorative accents.
2. The palette editor lists each adjustment in plain words, with before-and-after swatches for light and dark.
3. Nothing about the user's choice is rewritten in storage.

### 10.8 Semantic token system

**Naming:** `<category>.<role>.<variant>`, lower camel case within segments. CSS variables use the same path, prefixed and hyphenated, for example `--billo-color-primary-main`.

| Category | Tokens |
|---|---|
| Accent roles | `color.{primary,secondary,tertiary}.{main,on,container,onContainer,seed}` and `color.accent{K}.*` (only when N > 5) |
| Surfaces | `color.surface.{base,sunken,raised,overlay,inverse}` |
| Text | `color.text.{primary,secondary,disabled,inverse}` |
| Borders | `color.border.{subtle,default,strong}` |
| Actions | `color.action.{hover,pressed,selected,disabled,disabledBg,focusRing}` (hover = primary.main at 8%, pressed at 12%; selected = secondary.container) |
| Status | `color.status.{success,warning,error,info}.{main,on,container,onContainer}` |
| Finance | `color.finance.{owed,owes,settled}` |
| Charts | `color.chart.series.{1..K}`, `color.chart.{grid,axis,tooltipBg}` |
| Glass | `color.glass.{fill,border,highlight}`, `effect.glass.blur` |
| Gradients | `gradient.{background,accent}` |
| Elevation | `shadow.{1,2,3}`, `color.overlay.scrim` |
| Brand (fixed) | `brand.{ink,paper,accent}` |

**MUI mapping:**
- Tokens feed an MUI theme created with CSS variables and two `colorSchemes` (light and dark) [V].
- MUI's palette slots are mapped from tokens (`palette.primary.main` ← `color.primary.main`, `palette.background.default` ← `color.surface.base`, and so on).
- Billo-specific tokens live in a typed `theme.vars.billo` extension.

**Rules for components:**
1. Use MUI palette slots or `theme.vars.billo.*` only.
2. No hex, `rgb()` or `hsl()` literals outside `src/theme/`. This is to be enforced by a lint rule at implementation time.
3. No import of `Seed`, `SeedRole` or `THEME_CONFIG` outside `src/theme/`.

### 10.9 Palette editor

Location: Profile → Appearance.

- **Mode:** Light | Dark | System.
- **Palette list:** built-ins (read-only, with "Customise", which duplicates) and custom palettes (switch, rename, edit, duplicate, delete). Deleting the active palette reverts to the default built-in.
- **Seed inputs:** **rendered from `seedRoles()`**: one input per role, never a hard-coded set of five. Each input has:
  - a swatch, a hex field and a picker,
  - a role label: Primary, Base (backgrounds), Secondary, Accent, Ink (text and lines), Extra accent K,
  - a one-line "drives" hint taken from the participation matrix.
- **Live preview:** a miniature app (card, buttons, balance row, input, chart, status message) **in both light and dark at once** on md and wider, and a toggle on xs. It is generated in the browser with the same engine.
- **Report panel:** adjustments ([§10.7.9](#1079-adjustments-are-never-silent)), similarity warnings ([§10.7.6](#1076-similar-seed-colours)), status conflicts ([§10.7.5](#1075-status-colours)) and an optional "Suggest arrangement" button that proposes a role order without applying it.
- **Save** validates on the server ([§10.4](#104-palette-model)) and persists the seeds only.

### 10.10 Persistence and first render

**What is persisted** ([§12.10](#1210-user_preference), [§12.11](#1211-palette)):
- `user_preference`: theme mode and active palette reference.
- `palette`: name, seeds JSON, retired seeds and `config_version`.
- Generated tokens are **not** stored.

**Cross-device:** the database is the source of truth. Any device the user signs in on gets the same mode and palette.

**No flash of the wrong theme:**
1. For a signed-in request, the root layout reads `user_preference` along with the session. That is one small query.
2. The server generates tokens (memoised) and renders the CSS variables for **both** schemes in a `<style>` element in `<head>`, scoped by a `data-billo-scheme` attribute on `<html>`.
3. **Light or dark:** the server sets `data-billo-scheme` directly.
4. **System:**
   - A tiny blocking inline script in `<head>` (MUI's `InitColorSchemeScript` or equivalent [V]) sets `data-billo-scheme` from `matchMedia('(prefers-color-scheme: dark)')` before first paint.
   - A CSS `@media (prefers-color-scheme: dark)` rule covers the case where scripts are disabled.
   - The script also listens for operating-system changes.
5. `color-scheme: light dark` is set, so native form controls and scrollbars match.
6. **Signed-out pages** use the fixed brand palette. A non-sensitive `billo_mode` cookie remembers only light, dark or system.
7. **Switching:** mode and palette changes apply instantly on the client (attribute swap or browser-side generation), then persist through a Server Action.

### 10.11 Changing the seed count and migrating saved palettes

**Principle:** a palette's stored seeds are keyed by role, so a count change is a *normalisation*, not a data rewrite.

```text
normalizePalette(stored, cfg):
  roles = ROLE_PRIORITY.slice(0, cfg.seedColorCount)
  pool  = stored.seeds ∪ stored.retiredSeeds          # keyed by role
  seeds = for r in roles:
            pool has r ? pool[r]                       # keep the user's colour exactly
                       : { role: r, hex: deriveSeed(r, pool), origin: 'derived' }   # §10.5 rules
  retiredSeeds = pool entries whose role ∉ roles      # kept, never deleted
  return { ...stored, seeds, retiredSeeds, configVersion: cfg.configVersion }
```

**When normalisation runs:**
- On every read: it is pure and cheap.
- It is written back on the user's next save of that palette.
- An optional one-off backfill script may persist it for all palettes. That is not required for correctness.

**Examples:**

| Change | Effect on a saved v1 palette (5 seeds) |
|---|---|
| 5 → 3 | Keeps primary, neutral and secondary. Tertiary and neutralVariant move to `retiredSeeds` and are derived again at render time for core tokens |
| 3 → 5 (later) | Tertiary and neutralVariant are **restored exactly** from `retiredSeeds`. Nothing is lost |
| 5 → 10 | Keeps all 5. Adds accent1–accent5 with `origin: 'derived'`. The editor shows "5 new colour slots were added. Review them." |

**Release steps when changing N:**
1. Change `seedColorCount` and bump `configVersion` in `src/theme/config.ts`.
2. Re-author the built-in palettes for the new count.
3. Run the parameterised theme tests ([§14.5](#145-theme-engine-tests)).

No component changes are expected. If one is needed, that is a defect in the token boundary.

### 10.12 Theme engine acceptance criteria

| # | Criterion | Verified by |
|---|---|---|
| T-1 | The initial configuration supports exactly five seed colours | Unit test on `THEME_CONFIG`. The editor renders 5 inputs |
| T-2 | A user can create a palette using all five colours | E2E: create, save, reload, see the same 5 seeds |
| T-3 | All five colours influence the generated theme | "Influence test": for each role, rotating its seed's hue by 40° changes at least one core-UI token *and* at least one chart or gradient token, in both schemes |
| T-4 | Light and dark themes come from the same palette | Unit: `generateTheme` returns both from one input. Snapshot per built-in |
| T-5 | Switching theme mode keeps the selected palette | E2E |
| T-6 | Built-in and custom palettes are both supported | E2E: select a built-in, customise it, switch back |
| T-7 | Palette preferences persist across devices | E2E with two independent browser contexts for the same user |
| T-8 | Components use semantic tokens, not seed indexes | Lint rule (no colour literals or theme-internal imports outside `src/theme/`) plus review |
| T-9 | Changing the seed count needs no UI component rewrite | CI runs component and visual smoke tests with `seedColorCount` = 3, 5 and 10, with zero component changes |
| T-10 | The palette editor adapts to the configured count | Component test with N = 3, 5 and 10 |
| T-11 | Saved palettes have a documented, tested migration | Unit: 5→3→5 round trip restores the seeds exactly. 5→10 adds derived seeds flagged `derived` |
| T-12 | Contrast is checked in both schemes | Unit: the contract (§10.7.4) passes for every built-in. Property test (fast-check): random seed sets always pass after enforcement |
| T-13 | Status colours stay distinguishable | Unit: status colours are identical across all palettes. Conflict warnings fire for Masala |
| T-14 | No flash of the wrong theme | E2E: with system dark preference and a palette set, the first painted frame is already dark and themed |

---

## 11. Architecture and code organisation

### 11.1 System context

```mermaid
flowchart LR
    F[Friends' browsers<br/>phone, tablet, desktop] -->|HTTPS| V
    subgraph V[Vercel: one Next.js application]
      P[Presentation<br/>routes, components, Server Actions]
      AP[Application<br/>use cases]
      DM[Domain<br/>pure TypeScript]
      IN[Infrastructure<br/>Prisma, auth, email]
      P --> AP --> DM
      AP --> IN
    end
    IN -->|pooled connection| DB[(Neon PostgreSQL)]
    IN -.->|optional, later| EM[Resend email]
    GH[GitHub Actions<br/>CI, migrations, nightly backup] -->|direct connection| DB
    GH --> BK[(Encrypted backups,<br/>private storage)]
```

**Why a modular monolith [C-16]:**
- Twenty users need no independent scaling, deployment or fault isolation.
- One deployable keeps transactions local, which is essential for the financial guarantees in §6 and §7.
- Modules are separated by folders and import rules, not networks.

**Excluded:** microservices, Redis, queues, background workers and caches beyond in-process memoisation. Nothing in the requirements needs them. The only scheduled job, the nightly backup, runs in GitHub Actions, outside the app.

### 11.2 Layers and the dependency rule

```mermaid
flowchart TB
    PR[Presentation<br/>src/app, src/components, src/features/*/ui] --> AP[Application<br/>src/application]
    AP --> DO[Domain<br/>src/domain, src/theme/engine]
    AP --> PO[Ports<br/>interfaces in src/application/ports]
    IN[Infrastructure<br/>src/infrastructure] -.implements.-> PO
    PR -. composition root only .-> IN
```

| Layer | Contains | May import | Must not import |
|---|---|---|---|
| Domain | Money, splits, ledger, suggestions, settlement rules, edit rules, membership rules, policy functions (§4.3), theme engine | Domain only | React, Next.js, Prisma, MUI, anything with I/O |
| Application | Use cases, transaction orchestration, port interfaces, result and error types | Domain, ports | Prisma, Next.js, React |
| Infrastructure | Prisma repositories, the group lock, auth adapter, email adapter, clock, id generator | Application ports, Prisma, libraries | Presentation |
| Presentation | Routes, layouts, Server Actions (thin), components, forms, charts, theme provider | Application (through actions), domain types and pure helpers (for previews), theme tokens | Prisma, infrastructure (except the composition root that wires adapters) |

**Enforcement:** the rule is enforced at implementation time by lint import restrictions, for example ESLint `no-restricted-imports` or dependency-cruiser [V]. That check is part of CI.

### 11.3 Proposed code structure

Proposed only. Nothing here exists yet.

```text
billo/
├── src/
│   ├── app/                         # Next.js App Router (presentation)
│   │   ├── (public)/sign-in, sign-up, reset-password, invite/[token]
│   │   └── (app)/dashboard, groups, groups/[groupId]/{expenses,balances,analytics,members,activity},
│   │            settings/appearance
│   ├── components/                  # shared presentational components (tokens only)
│   ├── features/                    # per-feature UI + thin Server Actions
│   │   ├── groups/ invitations/ expenses/ settlements/ analytics/ appearance/
│   ├── application/
│   │   ├── use-cases/               # CreateExpense, UpdateExpense, CreateSettlement, …
│   │   ├── ports/                   # repository, clock, id, email, auth interfaces
│   │   └── errors.ts                # error code catalogue (§11.6)
│   ├── domain/
│   │   ├── money/ splits/ ledger/ settlement/ expense-edit/ membership/ policies/
│   ├── theme/
│   │   ├── config.ts                # THE place seedColorCount lives (§10.3)
│   │   ├── engine/                  # pure generation pipeline (§10.6)
│   │   ├── tokens/                  # token types and names (§10.8)
│   │   ├── palettes/                # built-in palette constants
│   │   └── mui/                     # adapter: tokens → MUI theme
│   └── infrastructure/
│       ├── db/                      # Prisma client, repositories, group lock
│       ├── auth/  email/  logging/
├── prisma/                          # schema.prisma, migrations (incl. raw SQL constraints)
├── tests/                           # integration/, e2e/, fixtures/
└── docs/  planning/  assets/        # this workspace
```

### 11.4 The financial mutation pipeline

Every financial mutation uses one helper, so no path can skip a step (INV-7, INV-9, INV-13).

```text
runFinancialMutation(actor, groupId, work):
  BEGIN
    lockGroup(groupId)                          # SELECT id FROM expense_group WHERE id = $1 FOR UPDATE
    m = loadMembership(groupId, actor)
    require m.status == ACTIVE                  else NOT_A_MEMBER
    require group not archived                  else GROUP_ARCHIVED
    ledgerBefore = loadLedger(groupId)
    { writes, auditEvent } = work(m, ledgerBefore)        # pure domain decisions
    apply writes
    ledgerAfter = computeLedger(loadLedger(groupId))
    require Σ ledgerAfter.net == 0              else ROLLBACK
    insert auditEvent with effects = diff(ledgerBefore, ledgerAfter)
  COMMIT
```

**Used by:** CreateExpense, UpdateExpense, DeleteExpense, ArchiveAllExpenses, RestoreAllExpenses, RestoreExpense, ClearGroup, CreateSettlement, VoidSettlement, LeaveGroup, RemoveMember and ArchiveGroup.

Non-financial mutations (rename group, palettes, preferences) use ordinary transactions.

### 11.5 Use-case catalogue

| Use case | Actor and precondition | Effect | Audit action |
|---|---|---|---|
| CreateGroup | Any user | Group, and the actor as OWNER | `GROUP_CREATED` |
| UpdateGroup | Owner | Name and description | `GROUP_UPDATED` |
| ArchiveGroup | Owner, `canArchiveGroup` (OD-3) | `archived_at` set | `GROUP_ARCHIVED` |
| CreateInvitation | Active member | Invitation row. Token returned once | `INVITATION_CREATED` |
| RevokeInvitation | Creator or owner | `revoked_at` set | `INVITATION_REVOKED` |
| AcceptInvitation | Signed-in user with a valid token | Membership ACTIVE | `MEMBER_JOINED` |
| DeclineInvitation | Signed-in user with a valid token | Response recorded | `INVITATION_DECLINED` |
| LeaveGroup | Active member, `canLeaveGroup` (OD-1) | Status LEFT | `MEMBER_LEFT` |
| RemoveMember | Owner, balance rule (OD-10) | Status REMOVED | `MEMBER_REMOVED` |
| CreateExpense | Active member | Expense and splits | `EXPENSE_CREATED` |
| UpdateExpense | `canEditExpense` (OD-2) | §7.2 | `EXPENSE_UPDATED` |
| DeleteExpense | `canEditExpense` (OD-2) | Soft delete | `EXPENSE_DELETED` |
| ArchiveAllExpenses | Active member | §6.9 | `EXPENSES_ARCHIVED` |
| RestoreAllExpenses, RestoreExpense | Active member | §6.9 | `EXPENSES_RESTORED` |
| ClearGroup | Owner, `canClearGroup`, every net 0 (C-26) | §6.9 | `EXPENSE_DELETED` and `SETTLEMENT_VOIDED`, one per record |
| CreateSettlement | `canRecordSettlement` (OD-6) | Settlement | `SETTLEMENT_CREATED` |
| VoidSettlement | `canVoidSettlement` (OD-7) | Void fields set | `SETTLEMENT_VOIDED` |
| GetGroupBalances | `canViewGroup` | Nets, pairs, suggestions | — |
| GetAnalytics | `canViewGroup`, or self for personal views | §8 measures | — |
| SavePalette / SetPreferences | Self | Palette and preference rows | — (A-10) |

### 11.6 Server Action contract and error codes

**Each Server Action:**
1. Parses input with a Zod schema shared with the form.
2. Resolves the session (no session → `UNAUTHENTICATED`).
3. Calls exactly one use case.
4. Returns a discriminated result.
5. Never throws to the client for expected failures.

```ts
// Conceptual
type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: ErrorCode; message: string; fieldErrors?: Record<string, string> };
```

| Code | When |
|---|---|
| `UNAUTHENTICATED` | No valid session |
| `NOT_A_MEMBER` | Actor is not an active member (also used for "group not found", to avoid revealing existence) |
| `FORBIDDEN` | A policy function refused |
| `VALIDATION_FAILED` | Zod or domain field errors |
| `SPLIT_SUM_MISMATCH` | Exact shares ≠ amount (includes the difference) |
| `PERCENT_TOTAL_INVALID` | Basis points ≠ 10,000 |
| `SHARE_TOO_SMALL` | A share computed below 1 paisa |
| `MEMBER_NOT_ACTIVE` | Payer, participant or settlement party not active |
| `FORMER_MEMBER_AFFECTED` | Edit would change a former member's figures (INV-11) |
| `STALE_VERSION` | Version mismatch (INV-13), the expense was archived, or the group changed since a bulk dialog was opened (§6.9) |
| `EXPENSE_DELETED` | Target expense is deleted |
| `GROUP_ARCHIVED` | Mutation on an archived group |
| `SETTLEMENT_EXCEEDS_BALANCE` | Amount above the cap (OD-5) |
| `SAME_PARTY` | Payer equals payee |
| `POSSIBLE_DUPLICATE` | Soft duplicate check (A-11). The client may resend with `confirmDuplicate: true` |
| `OUTSTANDING_BALANCE` | Leave or remove blocked (includes the amount). Clear all blocked because a balance is not 0 |
| `INVITATION_INVALID` | Unknown, expired or revoked token (one code, so validity is not revealed) |
| `INVITATION_EXHAUSTED` | Use cap reached |
| `ALREADY_MEMBER` | Accepting while already active |
| `RATE_LIMITED` | Limiter refused |
| `INTERNAL` | Unexpected failure. Logged with a request id, shown generically |

An idempotent replay of a settlement returns `ok: true` with the original settlement, not an error.

### 11.7 Technology stack and trade-offs

| Layer | Choice | Why | Trade-offs and cautions |
|---|---|---|---|
| Framework | Next.js App Router | Server rendering (theme without flash), Server Actions, one deployable | Server/client component boundaries take care. MUI with Emotion runs in client components and needs MUI's App Router cache provider [V] |
| Language | TypeScript, `strict` | Types across all layers | — |
| Database | PostgreSQL on Neon | Relational integrity, row locks, CHECKs, triggers. Neon branching suits dev and test | Idle databases suspend, so the first request is slower. Free-tier limits and restore window to verify [V] |
| ORM | Prisma | Typed queries, migrations | No DSL for CHECKs or triggers: use raw SQL in migrations. Interactive transactions and `FOR UPDATE` (through `$queryRaw`) must work with the chosen Neon driver or adapter [V]. `SUM` returns `BigInt` (§6.1) |
| Auth | Better Auth (preferred), or another maintained library | Email/password, database sessions, password reset, rate limiting, Prisma adapter [V] | Its tables follow its conventions. Billo references only `user.id` |
| UI | MUI with Emotion | Accessible, complete component set. CSS-variable themes with light and dark schemes [V] | Looks generic unless themed thoroughly (§9, §10). Bundle size needs watching |
| Animation | Motion | Declarative, supports reduced motion | Load lazily to limit bundle size |
| Charts | Recharts | React-friendly SVG charts | Colours are passed as resolved token values or CSS variables in `style`. Check SVG attribute support [V] |
| Validation | Zod | One schema for form and server | — |
| Colour | `@material/material-color-utilities` | HCT, tonal palettes, contrast helpers | API to verify. Apache-2.0 [V] |
| Hosting | Vercel | Zero-ops for Next.js | Hobby plan terms (non-commercial) and function limits to verify [V] |
| Email | Resend (optional) | Simple API | Needs a verified sending domain [V] |
| Tests | Vitest, fast-check, Playwright, axe-core | See §14 | — |

**Licensing:** dependencies should be permissively licensed (MIT, BSD, ISC, Apache-2.0, MPL-2.0). Check new dependencies before adding them.

---

## 12. Database design

### 12.1 Conventions

- **Identifiers:** `uuid` primary keys (`gen_random_uuid()`), except where the auth library dictates its own user id type. Billo references whatever it is.
- **Timestamps:** `timestamptz` in UTC. Calendar dates (`expense_date`, `settled_on`) are `date` values meaning Asia/Kolkata days.
- **Money:** `integer` paise, with CHECK constraints (§6.1).
- **Naming:** tables and columns in snake_case, mapped from Prisma models with `@@map` / `@map`.
- **Deletion on financial tables:** foreign keys are `ON DELETE RESTRICT`. Financial rows are never hard-deleted.
- **SQL beyond Prisma's DSL:** CHECK constraints, triggers and partial indexes live in raw SQL inside Prisma migrations. Each is listed in §12.13.

### 12.2 Entity relationships

```mermaid
erDiagram
    USER ||--o| USER_PREFERENCE : "has"
    USER ||--o{ PALETTE : "owns custom"
    USER ||--o{ GROUP_MEMBER : "is"
    EXPENSE_GROUP ||--o{ GROUP_MEMBER : "has"
    EXPENSE_GROUP ||--o{ INVITATION : "issues"
    INVITATION ||--o{ INVITATION_RESPONSE : "receives"
    USER ||--o{ INVITATION_RESPONSE : "gives"
    EXPENSE_GROUP ||--o{ EXPENSE : "contains"
    GROUP_MEMBER ||--o{ EXPENSE : "pays (payer)"
    EXPENSE ||--|{ EXPENSE_SPLIT : "is split into"
    GROUP_MEMBER ||--o{ EXPENSE_SPLIT : "carries share"
    EXPENSE_GROUP ||--o{ SETTLEMENT : "records"
    GROUP_MEMBER ||--o{ SETTLEMENT : "pays / receives"
    EXPENSE_GROUP ||--o{ AUDIT_EVENT : "logs"
    USER ||--o{ AUDIT_EVENT : "acts"
```

**The key relationship idea:** payers, split participants and settlement parties reference `group_member (group_id, user_id)` through **composite foreign keys**. The database itself guarantees that nobody outside a group can appear in its money. Active-at-write-time (INV-7) is checked by the use case, because former members legitimately remain on old rows.

### 12.3 `user` and authentication tables

- Created and owned by the authentication library: typically user, session, account (credential hash) and verification (reset tokens) [V].
- Billo adds nothing to these tables. Preferences live in `user_preference` so Billo stays decoupled from the library's schema.
- **Fields Billo relies on:** `user.id`, `user.name`, `user.email` (unique, case-insensitive), `user.created_at`.
- **Password reset tokens:** handled by the library's verification table (hashed, single-use, expiring). Billo adds no `password_reset_token` table unless the chosen library lacks this [V].
- **Account deletion:** out of v1 (OD-14).

### 12.4 `expense_group` and `group_member`

The table is named `expense_group` rather than `group`, because `GROUP` is an SQL keyword.

**`expense_group`:**

| Column | Type | Rules |
|---|---|---|
| id | uuid PK | |
| name | varchar(60) | not null, trimmed, 1–60 characters |
| description | varchar(280) | nullable |
| created_by | user id FK | not null |
| created_at, updated_at | timestamptz | not null |
| archived_at | timestamptz | nullable. Set means read-only (OD-3) |

**`group_member`:**

| Column | Type | Rules |
|---|---|---|
| group_id | uuid FK → expense_group | PK part |
| user_id | user id FK → user | PK part |
| role | enum `OWNER`, `MEMBER` | not null |
| status | enum `ACTIVE`, `LEFT`, `REMOVED` | not null |
| joined_at | timestamptz | not null. Updated on rejoin (A-12) |
| left_at | timestamptz | null when ACTIVE |
| removed_by | user id FK | set only when REMOVED |

**Constraints:**
- Primary key `(group_id, user_id)`.
- Partial unique index: one `OWNER` per group among active members, `WHERE role = 'OWNER' AND status = 'ACTIVE'`.
- CHECK `(status = 'ACTIVE') = (left_at IS NULL)`.

**Index:** `(user_id, status)` for "my groups".

### 12.5 `invitation` and `invitation_response`

**`invitation`:**

| Column | Type | Rules |
|---|---|---|
| id | uuid PK | |
| group_id | uuid FK | not null |
| token_hash | char(64) | SHA-256 hex of the token. **Unique**. The raw token is never stored |
| created_by | user id FK | not null |
| created_at | timestamptz | |
| expires_at | timestamptz | not null, > created_at |
| max_uses | smallint | CHECK 1–10 (A-7) |
| use_count | smallint | default 0. CHECK `0 ≤ use_count ≤ max_uses` |
| revoked_at, revoked_by | timestamptz, user id | nullable |
| invitee_email | citext | nullable. Reserved for email invitations later |

**Atomic acceptance**, inside the accept transaction, which prevents over-acceptance races:

```sql
UPDATE invitation SET use_count = use_count + 1
WHERE id = $1 AND revoked_at IS NULL AND expires_at > now() AND use_count < max_uses
RETURNING id;   -- zero rows → INVITATION_INVALID or INVITATION_EXHAUSTED
```

**`invitation_response`:**

| Column | Type | Rules |
|---|---|---|
| invitation_id | uuid FK | PK part |
| user_id | user id FK | PK part |
| response | enum `ACCEPTED`, `DECLINED` | |
| responded_at | timestamptz | |

**Why two tables:** a capped-use link can be answered by several people, and each needs its own response record.

**Why pending invitees cannot participate (C-4):** they have no `group_member` row. The composite foreign keys (§12.2) make it impossible to reference them in an expense or settlement.

### 12.6 `expense`

| Column | Type | Rules |
|---|---|---|
| id | uuid PK | |
| group_id | uuid FK → expense_group | not null |
| payer_user_id | user id | FK `(group_id, payer_user_id)` → group_member |
| amount_paise | integer | CHECK `amount_paise BETWEEN 1 AND 100000000` (OD-11) |
| expense_date | date | not null. Future dates per OD-12 (enforced in the domain) |
| category | enum (A-5) | not null |
| description | varchar(140) | not null, 1–140 characters |
| split_method | enum `EQUAL`, `EXACT`, `PERCENTAGE` | not null |
| version | integer | default 1. Incremented on every update (INV-13) |
| created_by, updated_by, deleted_by | user id | |
| created_at, updated_at, deleted_at | timestamptz | `deleted_at` set means soft-deleted |
| archived_at, archived_by | timestamptz, user id | nullable. Set means archived (C-26) |

**Constraints:**
- Unique `(id, group_id)`: the target of `expense_split`'s composite foreign key.
- CHECK `(archived_at IS NULL) = (archived_by IS NULL)` and CHECK `(deleted_at IS NULL) = (deleted_by IS NULL)`.

**Indexes:**
- `(group_id, expense_date DESC) WHERE deleted_at IS NULL`: lists and analytics.
- `(group_id, payer_user_id)`.
- `(group_id, archived_at)`.

### 12.7 `expense_split`

| Column | Type | Rules |
|---|---|---|
| expense_id | uuid | PK part |
| group_id | uuid | FK `(expense_id, group_id)` → expense(id, group_id) |
| user_id | user id | PK part. FK `(group_id, user_id)` → group_member |
| share_paise | integer | CHECK `share_paise >= 1` (A-2) |
| input_bp | integer | set only for PERCENTAGE. CHECK `input_bp BETWEEN 1 AND 10000` |
| input_paise | integer | set only for EXACT. CHECK `input_paise >= 1` |

**Constraints:**
- Primary key `(expense_id, user_id)`.
- INV-2 (Σ shares = amount) is enforced by a deferred constraint trigger (§12.13), in addition to the domain check.

**Index:** `(user_id)` for personal share analytics.

**Updates:** an expense update replaces its split rows inside the same transaction. The previous splits are preserved in the audit event's `before`.

### 12.8 `settlement`

| Column | Type | Rules |
|---|---|---|
| id | uuid PK | |
| group_id | uuid FK | not null |
| from_user_id | user id | FK `(group_id, from_user_id)` → group_member. The payer of the repayment |
| to_user_id | user id | FK `(group_id, to_user_id)` → group_member. The payee |
| amount_paise | integer | CHECK `amount_paise BETWEEN 1 AND 100000000` |
| settled_on | date | not null |
| note | varchar(140) | nullable |
| idempotency_key | uuid | not null |
| created_by, created_at | user id, timestamptz | |
| voided_at, voided_by, void_reason | timestamptz, user id, varchar(140) | nullable. Set once (OD-7) |
| archived_at, archived_by | timestamptz, user id | nullable. Set and cleared together with the expenses (C-26) |

**Constraints:**
- Unique `(group_id, idempotency_key)`.
- CHECK `from_user_id <> to_user_id`.
- CHECK `(voided_at IS NULL) = (voided_by IS NULL)`.
- CHECK `(archived_at IS NULL) = (archived_by IS NULL)`.
- Immutability trigger (§12.13).

**Index:** `(group_id, settled_on DESC)`.

### 12.9 `audit_event`

| Column | Type | Rules |
|---|---|---|
| id | bigint identity PK | Monotonic order within the database |
| group_id | uuid FK | nullable (for future non-group events) |
| actor_user_id | user id FK | not null |
| occurred_at | timestamptz | default now() |
| action | enum (§11.5 catalogue) | not null |
| entity_type | enum `GROUP`, `MEMBER`, `INVITATION`, `EXPENSE`, `SETTLEMENT` | |
| entity_id | text | |
| before | jsonb | null on create |
| after | jsonb | null on delete |
| effects | jsonb | `{ "netDelta": { "<userId>": <paise> } }` for financial actions |
| request_id | text | correlates with logs |

**Constraints:**
- Append-only trigger (§12.13).
- No foreign key `ON DELETE CASCADE` anywhere points at this table.

**Index:** `(group_id, occurred_at DESC)` for the activity feed. Expression index on `(entity_type, entity_id)` for expense history.

**JSON rule:** amounts inside JSON are numbers in paise (safe integers). Raw invitation tokens and passwords never appear in JSON.

### 12.10 `user_preference`

| Column | Type | Rules |
|---|---|---|
| user_id | user id PK, FK → user | `ON DELETE CASCADE` (not financial) |
| theme_mode | enum `LIGHT`, `DARK`, `SYSTEM` | default `SYSTEM` |
| active_palette_ref | varchar(60) | default `builtin:billo`. CHECK matches `^(builtin:[a-z0-9-]+\|custom:[0-9a-f-]{36})$` |
| updated_at | timestamptz | |

**Fallback:** an unknown built-in slug, or a custom palette that no longer exists or isn't owned by the user, falls back to `builtin:billo` at read time.

### 12.11 `palette`

| Column | Type | Rules |
|---|---|---|
| id | uuid PK | referenced as `custom:<id>` |
| owner_user_id | user id FK | `ON DELETE CASCADE` |
| name | varchar(40) | unique per owner on `lower(name)` |
| seeds | jsonb | CHECK `jsonb_typeof(seeds) = 'array'`. Contents validated in the application (§10.4) |
| retired_seeds | jsonb | default `'[]'` (§10.11) |
| config_version | integer | the `configVersion` last normalised against |
| created_at, updated_at | timestamptz | |

**Example `seeds` value:**

```json
[
  { "role": "primary",        "hex": "#C0392B", "origin": "user" },
  { "role": "neutral",        "hex": "#F5EBDD", "origin": "user" },
  { "role": "secondary",      "hex": "#2E7D4F", "origin": "user" },
  { "role": "tertiary",       "hex": "#C9A24B", "origin": "user" },
  { "role": "neutralVariant", "hex": "#4E342E", "origin": "user" }
]
```

**Why JSON and not a `palette_seed` table:** a palette is always read and written whole, and its size varies with N. JSON keyed by role keeps the count change (§10.11) free of schema migrations. Built-in palettes are code, not rows.

### 12.12 Rate limiting storage

- Use the authentication library's built-in limiter with **database** storage [V]. In-memory counters are useless on serverless, where each instance has its own memory.
- Add a Billo-owned `rate_limit` table (`key`, `window_start`, `count`) only if the library cannot do this.

### 12.13 Constraints that live in raw SQL

**INV-2: split sum (deferred, checked at commit):**

```sql
CREATE FUNCTION assert_split_sum(p_expense uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_amount integer; v_deleted timestamptz; v_sum bigint;
BEGIN
  SELECT amount_paise, deleted_at INTO v_amount, v_deleted FROM expense WHERE id = p_expense;
  IF NOT FOUND OR v_deleted IS NOT NULL THEN RETURN; END IF;
  SELECT COALESCE(SUM(share_paise), 0) INTO v_sum FROM expense_split WHERE expense_id = p_expense;
  IF v_sum <> v_amount THEN
    RAISE EXCEPTION 'INV-2 violated: expense % shares % <> amount %', p_expense, v_sum, v_amount;
  END IF;
END $$;

CREATE FUNCTION trg_split_sum_split() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN PERFORM assert_split_sum(COALESCE(NEW.expense_id, OLD.expense_id)); RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER split_sum_on_split AFTER INSERT OR UPDATE OR DELETE ON expense_split
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_split_sum_split();

CREATE FUNCTION trg_split_sum_expense() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN PERFORM assert_split_sum(NEW.id); RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER split_sum_on_expense AFTER INSERT OR UPDATE ON expense
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_split_sum_expense();
```

**INV-9: audit events are append-only:**

```sql
CREATE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% on % is not allowed', TG_OP, TG_TABLE_NAME; END $$;
CREATE TRIGGER audit_event_append_only BEFORE UPDATE OR DELETE ON audit_event
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER audit_event_no_truncate BEFORE TRUNCATE ON audit_event
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();
```

**INV-8: settlements are immutable except a one-time void, and archive or restore while not voided:**

```sql
CREATE OR REPLACE FUNCTION settlement_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE void_changed boolean; archive_changed boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'settlements cannot be deleted'; END IF;
  IF OLD.voided_at IS NOT NULL
     OR (NEW.id, NEW.group_id, NEW.from_user_id, NEW.to_user_id, NEW.amount_paise, NEW.settled_on,
         NEW.note, NEW.idempotency_key, NEW.created_by, NEW.created_at)
        IS DISTINCT FROM
        (OLD.id, OLD.group_id, OLD.from_user_id, OLD.to_user_id, OLD.amount_paise, OLD.settled_on,
         OLD.note, OLD.idempotency_key, OLD.created_by, OLD.created_at)
  THEN RAISE EXCEPTION 'settlements are immutable except a one-time void or archive/restore'; END IF;

  void_changed := (NEW.voided_at, NEW.voided_by, NEW.void_reason)
      IS DISTINCT FROM (OLD.voided_at, OLD.voided_by, OLD.void_reason);
  archive_changed := (NEW.archived_at, NEW.archived_by)
      IS DISTINCT FROM (OLD.archived_at, OLD.archived_by);
  IF void_changed AND (NEW.voided_at IS NULL OR archive_changed OR OLD.archived_at IS NOT NULL)
  THEN RAISE EXCEPTION 'invalid void'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER settlement_immutable BEFORE UPDATE OR DELETE ON settlement
  FOR EACH ROW EXECUTE FUNCTION settlement_guard();
```

**Database roles [A]:**
- Migrations run as the database owner (direct connection).
- The application connects as a role with only `SELECT`, `INSERT` and `UPDATE` on Billo tables, plus `DELETE` only on `expense_split`, `palette` and auth-library tables.
- The app can therefore never drop a trigger or truncate history.

### 12.14 Tables deliberately not created

| Not created | Why |
|---|---|
| Stored balances | C-9. Balances are derived (§6.4) |
| `expense_revision` | Audit events already hold full before and after snapshots |
| `category` | A fixed list in code (A-5) |
| Built-in `palette` rows | Code constants, versioned with the app |
| Generated theme tokens | Regenerated from seeds (§10.10) |
| `password_reset_token`, `login_attempt` | Provided by the auth library (§12.3, §12.12) [V] |

---

## 13. Security and data integrity

### 13.1 Threat model

This is a private app on the public internet.

| Threat | Main control |
|---|---|
| Credential stuffing or password guessing | Library password hashing, rate limiting (§13.5), minimum password length, invite-only sign-up (C-18) |
| A member seeing another group's data | Server-side membership guard on every read and write (§13.3) |
| A leaked or guessed invitation link | 256-bit tokens, stored hashed, expiry, use caps, revocation, `Referrer-Policy: no-referrer` on the invitation page |
| Double-recorded money | Idempotency keys, soft duplicate check, group lock |
| A buggy or malicious edit | Version checks, audit events with before and after, immutable settlements, DB-level invariants (§12.13) |
| Data loss | PITR plus encrypted nightly dumps, and a tested restore (§15.5) |
| Leaked secrets | Environment variables only, never in git or logs (§13.8) |

### 13.2 Authentication and sessions

- **Library:** a maintained library handles hashing, sessions, reset and limits. Billo writes no cryptography.
- **Cookies:** `httpOnly`, `Secure`, `SameSite=Lax`. Sessions are validated on the server for every request.
- **Lifetime:** about 30 days rolling, following library defaults [A][V]. Sign-out-everywhere is available.
- **Reset:** reset links are single-use, expire within 1 hour, and all sessions are revoked after a reset [A].

### 13.3 Authorization

**Rules:**
- Authorization happens in the application layer, never only in the UI. Client-side checks exist for convenience only.
- Every group read and write goes through `requireMember` / `requireActiveMember`.
- Queries are always scoped by group id, never fetched by expense id alone.

| Action | Non-member or pending invitee | Former member | Active member | Owner |
|---|:-:|:-:|:-:|:-:|
| View group data | ✗ | OD-9 (read-only) | ✓ | ✓ |
| Create expense | ✗ | ✗ | ✓ | ✓ |
| Edit or delete expense | ✗ | ✗ | OD-2 | ✓ |
| Record settlement | ✗ | ✗ | OD-6 | OD-6 |
| Void settlement | ✗ | ✗ | OD-7 | OD-7 |
| Archive all, restore all, restore one | ✗ | ✗ | ✓ | ✓ |
| Clear all, reset settlements | ✗ | ✗ | ✗ | ✓ (C-26) |
| Create invitation | ✗ | ✗ | ✓ | ✓ |
| Revoke invitation | ✗ | ✗ | own only | ✓ |
| Edit group details | ✗ | ✗ | ✗ | ✓ |
| Archive group | ✗ | ✗ | ✗ | OD-3 |
| Remove member | ✗ | ✗ | ✗ | OD-10 |
| Leave group | — | — | OD-1 | after transferring ownership (OD-10) |

**Archived groups:** every mutation is refused (`GROUP_ARCHIVED`), except unarchiving if OD-3 allows it.

### 13.4 Input validation

- Zod validates the shape at every Server Action. The domain validates meaning: sums, membership and policies.
- Client-sent shares, totals and balances are ignored. The server recomputes them (§1.2).
- Text fields are length-limited and trimmed. React escapes output. User text is never rendered with `dangerouslySetInnerHTML`.
- **SQL injection:** prevented by Prisma's parameterised queries. Raw SQL uses only `$queryRaw` tagged templates with interpolated parameters, never string concatenation or `$queryRawUnsafe` [V].

### 13.5 Rate limiting

| Endpoint | Limit (provisional) |
|---|---|
| Sign-in | 5 attempts per 15 min per email, and 20 per 15 min per IP |
| Sign-up and reset request | 5 per hour per IP |
| Invitation lookup | 30 per 10 min per IP (protects the database; token guessing is infeasible anyway) |

Storage per §12.12.

### 13.6 Transactions and concurrency

- **Financial mutations:** one transaction each, with the group row lock (§11.4).
- **Expense edits:** additionally optimistic, through `version` (INV-13).
- **Invitation acceptance:** uses the atomic conditional update (§12.5).
- **Isolation:** PostgreSQL's default READ COMMITTED is sufficient, because the lock serialises financial writes per group. Serializable isolation is not needed.
- **Retries:** none for business errors. A transaction that fails on a transient connection error is safe to retry once, because idempotency keys protect settlements and version checks protect edits.

### 13.7 Audit integrity

- Exactly one audit event per financial mutation, in the same transaction. Clear all writes one per record (INV-9).
- Append-only at the database level (§12.13). The application role cannot bypass it (§12.13, database roles).
- No hash chain or external anchoring. That is deliberate for a private app where the threat is mistakes, not a hostile administrator. Revisit if that changes.

### 13.8 Secrets and environment variables

- Secrets live only in Vercel and GitHub encrypted settings and local `.env.local`, which is git-ignored.
- An `.env.example` with names only is added when the app is scaffolded.
- Secrets, session ids, tokens and passwords are never logged.
- Every secret has a rotation note in the operations runbook (to be written in Phase 12).

### 13.9 HTTP security headers

- `Strict-Transport-Security` (HTTPS is enforced by Vercel).
- `X-Content-Type-Options: nosniff`.
- `frame-ancestors 'none'` (through CSP).
- `Referrer-Policy: strict-origin-when-cross-origin` (`no-referrer` on `/invite/*`).
- A Content-Security-Policy without third-party script origins. Allowing the inline theme script needs a nonce [V].

### 13.10 Privacy and logging

- Logs are structured JSON with a request id, user id, action and outcome. No email addresses, descriptions, amounts or tokens.
- No analytics or third-party trackers.

### 13.11 Dependencies

- Lockfile committed.
- `audit` run in CI.
- Licences checked before adding a dependency (§11.7).
- Updates batched monthly.

---

## 14. Testing strategy

### 14.1 Levels

| Level | Tool | Runs against | Purpose |
|---|---|---|---|
| Unit and property | Vitest, fast-check | Pure domain and theme engine | Prove invariants (INV-n, T-n) |
| Integration | Vitest | **Real PostgreSQL**: a disposable local database or Neon branch, never mocks | Constraints, triggers, locks, idempotency, authorization, use cases end to end |
| End-to-end | Playwright | The running app with a seeded database | User journeys, responsive layouts, theme first paint |
| Accessibility | axe-core with Playwright | Key screens in both schemes | Automated WCAG checks. Manual keyboard and screen-reader pass before release |

**Coverage targets [A]:**
- `src/domain/money`, `splits`, `ledger`, `settlement` and `expense-edit`: 100% lines and branches.
- `src/theme/engine`: ≥ 95%.
- Application use cases: ≥ 90%.
- No global target. Coverage is necessary, not sufficient: the property tests are what prove correctness.

### 14.2 Domain tests (unit and property)

| Area | Worked examples (golden) | Properties (fast-check) |
|---|---|---|
| Money parse and format | "1,234.5" → 123450. 12345678 → "₹1,23,456.78". Rejects "1.234", "-5", "1e3" | `parse(format(x)) == x` for every valid amount |
| Equal split | §6.3.1 (₹1,000 / 3) | Σ shares = amount; max − min ≤ 1; input order doesn't change the result (INV-2, INV-6) |
| Exact split | §6.3.2 | Accepts if and only if Σ = amount; the reported difference is exact |
| Percentage split | §6.3.3 (₹999.99 example) | Σ = amount; each share within 1 paisa of the exact proportion; order-independent (INV-5, INV-6) |
| Ledger | Goa Trip §6.5 (nets, pairs) | Σ net = 0 (INV-4); net(member) = Σ over pairs; permuting ledger rows doesn't change the result (INV-10) |
| Suggestions | §6.6 (Goa, counter-example) | Applying the suggestions zeroes every net; count ≤ n − 1; amounts ≥ 1 paisa |
| Settlement policy | OD-5 option chosen | Recording any suggestion passes `validateSettlement` (under OD-5a) |
| Edit after settlement | §7.4 X1–X5 | For any random edit, nets after = recompute(ledger after); settlements unchanged; former-member rule holds (INV-11) |
| Analytics | §8.2 | Σ paid = Σ shares = total (INV-12) for random ledgers and ranges; settlements never change spending |

### 14.3 Integration tests

- **Constraints:** each CHECK, composite foreign key and trigger in §12.13 rejects a violating write. Some are deliberately attempted with raw SQL.
- **Authorization matrix (§13.3):** for each action, a non-member, a pending invitee, a former member, an active member and the owner are tested. Each expects the documented outcome, including `NOT_A_MEMBER` for reads.
- **Concurrency:**
  - Two parallel `UpdateExpense` calls at the same version: exactly one succeeds, the other gets `STALE_VERSION`.
  - Two parallel settlements that are each within the cap but exceed it together: exactly one succeeds.
  - Two parallel acceptances of a single-use invitation: exactly one membership.
  - An edit racing a settlement: the final ledger satisfies INV-4, and the audit effects add up.
- **Idempotency:** replaying a settlement with the same key returns the original and creates no duplicate.
- **Audit:** every financial use case writes exactly one event with correct `effects`, and a failed use case writes none.
- **Invitations:** expired, revoked, exhausted and declined paths. A rejoin reactivates the membership.
- **Registration:** refused without a valid invitation, allowed for the first account, and not possible through the library's own endpoint.
- **Archive, restore, clear (§6.9):**
  - Archive then Restore all returns identical nets, for settled, partly settled and unsettled groups.
  - Archived rows change no balance, cap, dashboard or analytics figure.
  - Clear all is refused with any open balance, and for a member who is not the owner.
  - Property: after any successful Clear all, every net is 0, with or without archived rows.
- **Aggregates:** `BigInt` sums are converted safely, and no `BigInt` reaches a Server Action result.

### 14.4 End-to-end and visual

**Journeys:**
1. Sign up through an invitation, then sign in and out.
2. Create a group, invite with a link, and accept with a second user.
3. Add expenses with each split method.
4. View balances and suggestions, and record a partial settlement.
5. Edit an expense after a settlement and see the credit.
6. Leave blocked, then settle, then leave.
7. Analytics with a date filter.
8. Appearance: switch palette and mode, create a custom palette, reload on a second browser context.

**Widths:** screenshots of key screens at 360, 390, 768, 1024, 1440 and 1920, in light and dark.

**First paint:** with system dark and a custom palette, the first screenshot is already themed (T-14).

### 14.5 Theme engine tests

All T-1…T-14 checks in §10.12 are covered. In particular:
- **Parameterised configuration:** the engine and editor tests run with `seedColorCount` = 3, 5 and 10.
- **Influence test** (T-3).
- **Contrast contract** for all built-ins, plus a property test over random seed sets (T-12).
- **Migration round trips** (T-11).
- **Status constancy** (T-13).
- **Determinism:** the same palette always gives the same tokens.
- **Seed integrity:** stored seeds are never altered by generation.

### 14.6 Release checklist (manual)

- [ ] Keyboard-only pass of the main journeys.
- [ ] Screen-reader pass (VoiceOver or TalkBack) on the dashboard, add-expense and settle-up screens.
- [ ] A real Android phone and a real iPhone.
- [ ] A restore drill completed within the last 30 days (§15.5).
- [ ] Every open decision touched by the release is resolved, or its placeholder is accepted in writing.

---

## 15. Deployment and operations

### 15.1 Environments

| Environment | App | Database | Purpose |
|---|---|---|---|
| Local | `next dev` | Local PostgreSQL or a personal Neon branch | Development and integration tests |
| Preview | Vercel preview per branch | A Neon **development** branch, never production [V] | Review on real devices |
| Production | Vercel production | Neon main branch | Friends' use |

**Version control:** git, with `main` always deployable. Feature branches and pull requests, even when working solo, so that CI and self-review run before merge.

### 15.2 Continuous integration (GitHub Actions)

On every pull request:
1. Typecheck.
2. Lint, including the layer import rules and the no-colour-literal rule.
3. Unit and property tests.
4. Integration tests against a PostgreSQL service container.
5. Dependency audit.

E2E smoke tests run on the preview deployment.

### 15.3 Database migrations

- **Authoring:** with Prisma Migrate. Raw SQL (§12.13) lives in the same migration files.
- **Production:** `prisma migrate deploy` runs from a GitHub Actions job, using the direct (non-pooled) connection, **before** promoting the release. It is never run inside the Vercel build, so preview builds can never touch production.
- **Shape:** migrations are forward-only. A destructive change is done in two releases: expand, then contract.

### 15.4 Configuration

| Variable | Where | Notes |
|---|---|---|
| `DATABASE_URL` | Vercel | Pooled connection, application role |
| `DIRECT_URL` | GitHub Actions secret | Owner role, migrations and backups only |
| `AUTH_SECRET`, `AUTH_URL` (names per library) | Vercel | [V] |
| `RESEND_API_KEY` | Vercel | Only once email exists (OD-8) |
| `BACKUP_AGE_PUBLIC_KEY` | GitHub Actions secret | Encrypts dumps. The private key is kept offline by the owner |

### 15.5 Backups and restore

**Layer 1: Neon's point-in-time restore.** Window per plan [V]. Covers recent mistakes.

**Layer 2: nightly logical backup.**
- A scheduled GitHub Actions workflow runs `pg_dump --format=custom` through `DIRECT_URL`, encrypts the dump with `age`, and stores it in private storage: a private Actions artifact (retention limit to verify [V]) or a private object-storage bucket.
- 30-day retention.

**Restore procedure:**
1. Create a new Neon branch or database.
2. Decrypt the dump with the offline key.
3. Run `pg_restore` into it.
4. Run the verification script:
   - row counts per table,
   - INV-2 and INV-4 recomputed for every group,
   - audit event count ≥ financial row count.
5. Point a preview deployment at it and sign in.
6. Only then switch production, if this is a real restore.

**Drill:** perform the restore procedure end to end monthly and before every release that changes the schema. Record the date and outcome in `planning/`. A backup that has never been restored is not counted as a backup.

### 15.6 Logging and monitoring

- Structured logs (§13.10) go to Vercel's log view. Retention is short [V].
- Expected errors (business codes) log at `info`. Unexpected errors log at `error` with the request id.
- Error tracking per OD-13.
- No uptime service, APM or dashboards. They are not needed at this scale.

---

## 16. Implementation roadmap and estimates

> **Nothing below is implemented.** Phases describe planned work.

### 16.1 Phase dependency graph

```mermaid
flowchart LR
    P1[1 Foundations] --> P2[2 Auth]
    P2 --> P3[3 Groups and invitations]
    P3 --> P4[4 Expenses and split engine]
    P4 --> P5[5 Ledger and balances]
    P5 --> P6[6 Settlements]
    P6 --> P7[7 Editing and audit history]
    P7 --> P8[8 Analytics]
    P1 --> P9[9 Theme engine]
    P9 --> P10[10 UI polish and responsive]
    P8 --> P10
    P10 --> P11[11 Security review]
    P11 --> P12[12 Deploy, backup and restore]
    P1 -. deploy skeleton early .-> P12
```

**Can run in parallel:**
- Phase 9 (theme engine) once Phase 1's token contract exists.
- Domain work for Phases 4–6 (pure functions and tests) ahead of its UI.

**Strictly sequential:** 2 → 3 → 4 → 5 → 6 → 7. Each needs the previous one's data and rules.

### 16.2 Phases

Hours are realistic estimates for implementation, including each phase's own tests. Review time and integration are counted separately in §16.3.

**Phase 1: Foundations (19 h)**
- **Objectives:** a working skeleton that enforces the architecture from day one.
- **Deliverables:**
  - repository, Next.js, TypeScript strict, lint (layer rules, no colour literals), Vitest, Playwright, CI;
  - Neon development branch, empty Vercel deployment;
  - the token contract (§10.8) with the default built-in palette rendered statically;
  - the app shell (navigation per §9.3);
  - an initial schema migration skeleton.
- **Depends on:** none.
- **AC:** CI green on an empty feature. A component using a hex literal fails lint. The app deploys to Vercel.
- **Risks:** MUI with Emotion App Router setup [V]; scope creep into styling.

**Phase 2: Authentication and accounts (11 h)**
- **Objectives:** secure email/password accounts.
- **Deliverables:**
  - auth library integration, sign-up, sign-in, sign-out, sign-out-everywhere;
  - protected routes;
  - rate limiting;
  - `canRegister` (OD-4);
  - the reset path per OD-8.
- **Depends on:** Phase 1.
- **AC:** FR-AUTH-1…10. Protected routes are unreachable without a session. The limiter refuses the configured attempt.
- **Risks:** library and Prisma/Neon adapter compatibility [V]; the reset approach is undecided (OD-8).

**Phase 3: Groups and invitations (15 h)**
- **Objectives:** groups people can join safely.
- **Deliverables:**
  - group create, edit and archive (OD-3);
  - membership with roles and statuses;
  - invitation create, revoke, accept and decline;
  - the invitation landing page;
  - `requireActiveMember`;
  - the authorization matrix tests for these actions.
- **Depends on:** Phase 2.
- **AC:** FR-GRP and FR-INV criteria. The concurrent single-use acceptance test passes.
- **Risks:** the sign-up-through-invitation flow (OD-4); token handling mistakes.

**Phase 4: Expenses and split engine (17 h)**
- **Objectives:** correct expenses.
- **Deliverables:**
  - money module, the three split algorithms with golden and property tests;
  - `expense` and `expense_split` with constraints and the INV-2 trigger;
  - create and list expenses with filters;
  - the expense form (§9.4);
  - `runFinancialMutation` (§11.4) and audit writing for create.
- **Depends on:** Phase 3.
- **AC:** FR-EXP-1…4, 8–10. INV-1, 2, 3, 5, 6 proven. Tampered client shares are ignored.
- **Risks:** form complexity across three methods; rounding edge cases.

**Phase 5: Ledger and balances (8 h)**
- **Objectives:** trustworthy balances.
- **Deliverables:**
  - `computeLedger`, pair balances, `suggestSettlements`;
  - balances tab and dashboard position;
  - the Goa Trip golden fixture.
- **Depends on:** Phase 4.
- **AC:** FR-BAL-1…4. INV-4 and INV-10 property tests pass.
- **Risks:** OD-5 undecided affects how pair balances are labelled (§6.8).

**Phase 6: Settlements (8 h)**
- **Objectives:** record repayments safely.
- **Deliverables:**
  - CreateSettlement with the cap (OD-5), idempotency, soft duplicate check, settle-up flow;
  - history;
  - void (OD-7);
  - the immutability trigger.
- **Depends on:** Phase 5.
- **AC:** FR-SET-1…7. Replay and race tests pass.
- **Risks:** OD-5, OD-6 and OD-7 must be decided here.

**Phase 7: Expense editing and audit history (20 h)**
- **Objectives:** C-3 implemented exactly.
- **Deliverables:**
  - UpdateExpense and DeleteExpense (§7.2), the former-member rule, version checks;
  - effect preview;
  - the expense history view and activity feed;
  - leave and remove (OD-1, OD-10).
- **Depends on:** Phase 6.
- **AC:** §7.4 X1–X6 as tests. INV-8, 9, 11, 13. Leave blocked with an outstanding balance.
- **Risks:** the highest-risk phase. Subtle ledger bugs; UX of credits and reopened debts.

**Phase 8: Analytics (15 h)**
- **Objectives:** spending insight without confusion.
- **Deliverables:** the §8 measures as SQL aggregates, the analytics screens, the dashboard charts and date filters.
- **Depends on:** Phase 7 (ledger stable).
- **AC:** FR-ANA-1…8. INV-12. The §8.2 fixture matches.
- **Risks:** mislabelling paid versus share; chart accessibility.

**Phase 9: Configurable multi-colour theme engine (24 h)**
- **Objectives:** §10 in full.
- **Deliverables:**
  - the engine (HCT, tone tables, contrast enforcement, status, charts, gradients and glass);
  - the MUI adapter;
  - persistence and no-flash first render;
  - the palette editor with dual preview and adjustment report;
  - built-in palettes;
  - `normalizePalette`;
  - the parameterised tests.
- **Depends on:** Phase 1 (token contract), Phase 2 (user).
- **AC:** T-1…T-14.
- **Risks:** colour-science edge cases; tuning thresholds; first-paint correctness in system mode [V].

**Phase 10: UI polish and responsive testing (24 h)**
- **Objectives:** a polished, accessible experience at every width.
- **Deliverables:**
  - glass treatment per §9.2, motion per §9.7;
  - empty, loading and error states (§9.5);
  - the responsive matrix (§9.8), the axe checks and the manual device pass.
- **Depends on:** Phases 8 and 9.
- **AC:** §9.6 and §9.8 criteria. No axe violations at AA on key screens.
- **Risks:** open-ended polish. Time-box it.

**Phase 11: Security review (17 h, including the cross-cutting tests)**
- **Objectives:** confidence before friends' data goes in.
- **Deliverables:**
  - the complete authorization matrix and concurrency suites (§14.3);
  - a header and CSP review;
  - a check that no secrets or tokens appear in logs;
  - a dependency audit;
  - the application database role in place.
- **Depends on:** Phase 10.
- **AC:** every §13 control verified and documented.
- **Risks:** late discoveries that force rework.

**Phase 12: Deployment and backup/restore verification (11 h)**
- **Objectives:** a production deployment that can be recovered.
- **Deliverables:**
  - the production environment, the migration job, the nightly encrypted backup;
  - the restore procedure, run once end to end;
  - a short runbook in `planning/`.
- **Depends on:** Phase 11 (skeleton from Phase 1).
- **AC:** §15 complete. A restore drill is recorded.
- **Risks:** platform limits [V]; secret handling.

### 16.3 Estimates

These are provisional estimates, not guarantees.

**Revision:**
- An earlier assessment gave 90 / 190 / 209 hours for MVP / complete / hardened.
- This design adds the **configurable multi-seed theme engine**: N seeds, role mapping, dual-scheme generation, a palette editor with previews, migration and parameterised tests. That costs about **24 h instead of the earlier 9 h**, adding about 15 h to the complete and hardened tiers.
- The MVP is unchanged, because it ships with the default built-in palette only.

| Scope | Min | Realistic | Worst |
|---|---:|---:|---:|
| Functional MVP (Phases 1–6, basic edit and delete with audit from Phase 7, minimal deploy) | 62 h | **90 h** | 150 h |
| Complete application (Phases 1–10, review, integration) | 119 h | **205 h** | 353 h |
| Thoroughly tested and hardened (all phases) | 129 h | **224 h** | 383 h |

**Hardened realistic, broken down:** phases 189 h + review and comprehension of generated code 20 h + integration and bug fixing 15 h = **224 h**.

**Review is development, not overhead.** Reading, understanding and testing AI-generated code is part of every phase. The 20 h line above is the *minimum* for an experienced developer.

**Working target:** the developer is also learning and reviewing, so plan with a buffer of +15% to +35%:

> **Working target: about 250–300 hours** for the hardened application (224 h × 1.15–1.35 ≈ 258–302 h).

| Target | 20 focused h/week | 30 focused h/week |
|---|---:|---:|
| MVP with buffer (~115 h) | ~6 weeks | ~4 weeks |
| Hardened with buffer (~275 h) | ~14 weeks | ~9 weeks |

A "focused hour" is engineering time, not time at the desk.

**A major integration bug** (a wrong ledger or edit model found late, or a theme first-render rework) costs an extra 10–45 h. That is covered by the worst-case column, not by the realistic one.

### 16.4 Biggest risks

1. **Ledger and edit-after-settlement correctness, including concurrency.** A single mutation path that skips the lock or audit corrupts balances quietly.
   - *Mitigation:* one pipeline (§11.4), DB-level invariants (§12.13), property and race tests (§14).
2. **Authorization and invitation handling.** A missed membership check exposes a group's finances.
   - *Mitigation:* one guard, composite foreign keys, the matrix tests.
3. **Verification debt and theme scope.** Financial code nobody can explain, and an open-ended colour engine.
   - *Mitigation:* explicit review time, time-boxed Phases 9–10, and the T-n criteria as the definition of done.

---

## 17. Facts to verify before implementation

Written from memory, not checked against current documentation. Verify each before depending on it.

| # | Fact assumed | Affects |
|---|---|---|
| V-1 | Better Auth supports email/password, database sessions, password reset, database-backed rate limiting and a Prisma adapter; check its hashing algorithm and table names | §5.1, §12.3, §12.12 |
| V-2 | Prisma interactive transactions and `$queryRaw` `FOR UPDATE` work with the chosen Neon connection method | §11.4, §13.6 |
| V-3 | Prisma returns PostgreSQL `bigint` aggregates as JavaScript `BigInt` | §6.1 |
| V-4 | MUI supports CSS-variable themes with `colorSchemes` (light and dark), a data-attribute selector and `InitColorSchemeScript`, plus the App Router Emotion cache provider | §10.8, §10.10 |
| V-5 | `@material/material-color-utilities` provides HCT, TonalPalette and contrast utilities under Apache-2.0, and runs in both browser and server | §10.7 |
| V-6 | Neon free-tier limits, autosuspend behaviour and point-in-time restore window | §11.7, §15.5 |
| V-7 | Vercel Hobby plan terms (non-commercial use) and function limits; preview deployments can use separate environment variables | §11.7, §15.1 |
| V-8 | Resend requires a verified domain to send to arbitrary recipients | OD-8 |
| V-9 | GitHub Actions artifact retention limits for private repositories | §15.5 |
| V-10 | `prefers-reduced-transparency` browser support | §9.2 |
| V-11 | Recharts accepts CSS variables for series colours | §11.7 |
| V-12 | Font licences (OFL) for the chosen display and UI typefaces, and icon set licence | §9.1 |
| V-13 | Next.js Server Actions' built-in origin checking (CSRF) and CSP nonce support for inline scripts | §13.4, §13.9 |

---

## 18. Requirement coverage

Maps each area of the originating brief to where this document covers it.

| Brief area | Covered in |
|---|---|
| Product overview, brand, platform | §2, §9.1, §10.2 |
| Authentication and accounts | §5.1, §12.3, §13.2, §13.5 |
| Groups | §5.2, §12.4, §13.3 |
| Invitations | §5.3, §12.5, §13.1 |
| Expenses and split methods | §5.4, §6.3, §12.6–12.7 |
| Financial calculations (paise, rounding, ₹1,000 / 3 example) | §6.1–6.3 |
| Balances, pairwise, suggestions, greedy caveat | §5.5, §6.4–6.6, §6.8 |
| Settlements, partial, duplicates, immutability | §5.5, §6.7, §12.8, §12.13 |
| Editing after settlements, with examples | §7 |
| Individual contribution (paid versus share) | §8.1–8.2 |
| Analytics and Asia/Kolkata timezone | §8 |
| Confirmed decisions and flagged open decisions | §4 |
| Visual direction, components, responsive widths, states, accessibility, motion | §9 |
| Configurable multi-colour theme engine (five seeds, configurable N) | §10 (T-1…T-14 in §10.12) |
| Technical stack and trade-offs | §11.7, §17 |
| Architecture layers and code organisation | §11.1–11.6 |
| Database design (all tables, constraints, BigInt, palettes) | §12 |
| Security and data integrity | §13 |
| Testing strategy | §14 |
| Deployment and operations | §15 |
| Roadmap, phases and estimates | §16 |
| Guidance for AI agents | §1 |

---

## 19. Change log

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-14 | First complete draft. No implementation exists. Open decisions OD-1…OD-14 awaiting the owner |
| 0.2 | 2026-12-14 | Resolved OD-4 (open sign-up behind `canRegister`, DR-001) and OD-8 (owner-issued one-time reset link, DR-002) ahead of Phase 2 |
| 0.3 | 2026-12-15 | Resolved OD-3 (DR-003), OD-9 (DR-004), and OD-10 (DR-005) ahead of Phase 3 |
| 0.4 | 2026-12-15 | Resolved OD-2 (DR-006), OD-11 (DR-007), and OD-12 (DR-008) ahead of Phase 4 |
| 0.5 | 2026-12-16 | OD-4 changed to invite-only sign-up (DR-010 supersedes DR-001). Added C-26, A-17, FR-EXP-11…14 and §6.9 for Archive all, Restore and Clear all (DR-009). Defined "live". Updated INV-2, INV-8, INV-9, §7.2, §8, §11.4–11.6, §12.6, §12.8, §12.13, §13 and §14.3 to match. Status updated: an implementation exists and does not yet match C-18 and C-26 |
