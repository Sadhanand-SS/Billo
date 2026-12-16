-- Phase 6 Migration: Settlements, Composite FKs, Idempotency Key, and INV-8 Immutability Trigger (§12.8, §12.13)

CREATE TABLE "settlement" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "group_id" UUID NOT NULL,
    "from_user_id" TEXT NOT NULL,
    "to_user_id" TEXT NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "settled_on" DATE NOT NULL,
    "note" VARCHAR(140),
    "idempotency_key" UUID NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_at" TIMESTAMPTZ(6),
    "voided_by" TEXT,
    "void_reason" VARCHAR(140),

    CONSTRAINT "settlement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "settlement_amount_paise_check" CHECK ("amount_paise" BETWEEN 1 AND 100000000),
    CONSTRAINT "settlement_different_parties_check" CHECK ("from_user_id" <> "to_user_id"),
    CONSTRAINT "settlement_void_consistency_check" CHECK (("voided_at" IS NULL) = ("voided_by" IS NULL)),
    CONSTRAINT "settlement_note_len_check" CHECK ("note" IS NULL OR char_length(btrim("note")) BETWEEN 1 AND 140),
    CONSTRAINT "settlement_void_reason_check" CHECK ("void_reason" IS NULL OR char_length(btrim("void_reason")) BETWEEN 1 AND 140)
);

-- Indexes & idempotency unique key (§12.8)
CREATE UNIQUE INDEX "settlement_group_id_idempotency_key_key"
    ON "settlement"("group_id", "idempotency_key");

CREATE INDEX "settlement_group_id_settled_on_idx"
    ON "settlement"("group_id", "settled_on" DESC, "created_at" DESC);

-- Foreign keys (ON DELETE RESTRICT, composite FKs to group_member)
ALTER TABLE "settlement" ADD CONSTRAINT "settlement_group_id_fkey"
    FOREIGN KEY ("group_id") REFERENCES "expense_group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "settlement" ADD CONSTRAINT "settlement_group_id_from_user_id_fkey"
    FOREIGN KEY ("group_id", "from_user_id") REFERENCES "group_member"("group_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "settlement" ADD CONSTRAINT "settlement_group_id_to_user_id_fkey"
    FOREIGN KEY ("group_id", "to_user_id") REFERENCES "group_member"("group_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "settlement" ADD CONSTRAINT "settlement_created_by_fkey"
    FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "settlement" ADD CONSTRAINT "settlement_voided_by_fkey"
    FOREIGN KEY ("voided_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- INV-8: settlements are immutable except a one-time void (§12.13)
CREATE FUNCTION settlement_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'settlements cannot be deleted';
  END IF;

  IF OLD.voided_at IS NOT NULL
     OR NEW.voided_at IS NULL
     OR (
       NEW.id, NEW.group_id, NEW.from_user_id, NEW.to_user_id, NEW.amount_paise,
       NEW.settled_on, NEW.note, NEW.idempotency_key, NEW.created_by, NEW.created_at
     ) IS DISTINCT FROM (
       OLD.id, OLD.group_id, OLD.from_user_id, OLD.to_user_id, OLD.amount_paise,
       OLD.settled_on, OLD.note, OLD.idempotency_key, OLD.created_by, OLD.created_at
     )
  THEN
    RAISE EXCEPTION 'settlements are immutable except a one-time void';
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER settlement_immutable
  BEFORE UPDATE OR DELETE ON "settlement"
  FOR EACH ROW EXECUTE FUNCTION settlement_guard();
