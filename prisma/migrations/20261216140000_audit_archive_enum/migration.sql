-- Batch 3 / F-07: Add archive & restore audit enum values in their own migration
-- (PostgreSQL forbids using newly added enum values inside the transaction that alters the type)

ALTER TYPE "audit_action" ADD VALUE IF NOT EXISTS 'EXPENSES_ARCHIVED';
ALTER TYPE "audit_action" ADD VALUE IF NOT EXISTS 'EXPENSES_RESTORED';
