# Billo

A private expense-sharing web app for a small group of friends (about 5–20 people). Record shared expenses, split them fairly (equal, exact or percentage), see who owes whom, record repayments, and understand group spending. INR only.

**Status:** pre-development. No application code exists yet.

## Start here

**[docs/design/BILLO_MASTER_DESIGN.md](docs/design/BILLO_MASTER_DESIGN.md)** is the single source of truth for the product, its financial rules, architecture, database, theme engine and roadmap. Read its §1 before contributing. Open product decisions are listed in its §4.3.

## Workspace

| Path | Purpose |
|---|---|
| `docs/design/` | Master design document |
| `docs/architecture/`, `docs/database/`, `docs/ui-ux/` | Detailed sub-documents (added as needed; must not contradict the master) |
| `docs/decisions/` | Decision records (`DR-NNN-title.md`) resolving open decisions |
| `planning/milestones/`, `planning/implementation/` | Phase plans, progress, restore-drill records |
| `assets/branding/`, `assets/references/`, `assets/ui-references/` | Brand assets and visual references |

## Planned stack

Next.js (App Router), TypeScript, PostgreSQL on Neon, Prisma, Better Auth, MUI with Emotion, Motion, Recharts, Zod, Vercel. Optionally Resend.
