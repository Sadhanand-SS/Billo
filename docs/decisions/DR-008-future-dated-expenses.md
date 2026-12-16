# DR-008: Future-Dated Expenses Policy (OD-12)

- **Date:** 2026-12-15
- **Status:** Accepted
- **Resolves:** OD-12

## Context

Expenses carry a calendar date in `Asia/Kolkata`. Allowing arbitrary future dates complicates monthly analytics and confuses friends reviewing recent spending.

## Decision

Choose **Option (a)**: Future-dated expenses are **not allowed**.

- `expense_date` may be at most today's calendar date in `Asia/Kolkata`.
- Enforced in the domain (`isFutureIstDate`) and reflected in the expense form's date picker.
