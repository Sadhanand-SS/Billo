-- Batch 3 remediation: track archive batch cohort on expense and settlement so
-- Restore All only re-activates archived settlements justified by unmodified expenses
-- from their original archive batch (never unrelated post-archive expenses like E3).

ALTER TABLE "expense"
  ADD COLUMN "archive_batch_id" UUID;

ALTER TABLE "settlement"
  ADD COLUMN "archive_batch_id" UUID,
  ADD CONSTRAINT "settlement_archive_batch_check"
    CHECK (("archived_at" IS NOT NULL) OR ("archive_batch_id" IS NULL));

CREATE INDEX "expense_group_id_archive_batch_id_idx" ON "expense"("group_id", "archive_batch_id");
CREATE INDEX "settlement_group_id_archive_batch_id_idx" ON "settlement"("group_id", "archive_batch_id");
