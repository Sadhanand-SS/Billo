# DR-007: Maximum Single Expense Amount (OD-11)

- **Date:** 2026-12-15
- **Status:** Accepted
- **Resolves:** OD-11

## Context

Money in Billo is stored as integer paise (`INTEGER` in PostgreSQL) and computed in plain JavaScript safe integers. Bounding a single expense prevents overflow in `amount * basisPoints` products and accidental extra zeroes.

## Decision

Set the maximum amount for a single expense to **₹10,00,000.00 (`100,000,000` paise)**.

- Enforced in the domain (`MAX_EXPENSE_PAISE`), Zod schemas, and PostgreSQL CHECK constraint `amount_paise BETWEEN 1 AND 100000000`.
