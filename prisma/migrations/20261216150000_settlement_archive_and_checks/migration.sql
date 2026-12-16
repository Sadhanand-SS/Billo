-- Batch 3 / F-03 & F-49: Archive/restore settlements together with expenses and enforce null-pair checks

ALTER TABLE "settlement"
  ADD COLUMN "archived_at" TIMESTAMPTZ(6),
  ADD COLUMN "archived_by" TEXT,
  ADD CONSTRAINT "settlement_archive_pair_check"
    CHECK (("archived_at" IS NULL) = ("archived_by" IS NULL));

ALTER TABLE "settlement"
  ADD CONSTRAINT "settlement_archived_by_fkey"
    FOREIGN KEY ("archived_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "settlement_group_id_archived_at_idx" ON "settlement"("group_id", "archived_at");

-- F-49: Pair checks on expense archive & delete columns (§12.6)
ALTER TABLE "expense"
  ADD CONSTRAINT "expense_archived_pair_check" CHECK (("archived_at" IS NULL) = ("archived_by" IS NULL)),
  ADD CONSTRAINT "expense_deleted_pair_check" CHECK (("deleted_at" IS NULL) = ("deleted_by" IS NULL));

-- INV-8 (§12.13): settlements are immutable except a one-time void, or archive/restore while unvoided
CREATE OR REPLACE FUNCTION settlement_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  void_changed boolean;
  archive_changed boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'settlements cannot be deleted';
  END IF;

  IF OLD.voided_at IS NOT NULL
     OR (
       NEW.id, NEW.group_id, NEW.from_user_id, NEW.to_user_id, NEW.amount_paise,
       NEW.settled_on, NEW.note, NEW.idempotency_key, NEW.created_by, NEW.created_at
     ) IS DISTINCT FROM (
       OLD.id, OLD.group_id, OLD.from_user_id, OLD.to_user_id, OLD.amount_paise,
       OLD.settled_on, OLD.note, OLD.idempotency_key, OLD.created_by, OLD.created_at
     )
  THEN
    RAISE EXCEPTION 'settlements are immutable except a one-time void or archive/restore';
  END IF;

  void_changed := (NEW.voided_at, NEW.voided_by, NEW.void_reason)
      IS DISTINCT FROM (OLD.voided_at, OLD.voided_by, OLD.void_reason);
  archive_changed := (NEW.archived_at, NEW.archived_by)
      IS DISTINCT FROM (OLD.archived_at, OLD.archived_by);

  IF void_changed AND (NEW.voided_at IS NULL OR archive_changed OR OLD.archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'invalid void';
  END IF;

  RETURN NEW;
END $$;
