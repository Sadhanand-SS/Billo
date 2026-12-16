-- Phase 4 Migration: Expenses, Expense Splits, Composite FKs, and Deferred INV-2 Trigger (§12.6, §12.7, §12.13)

CREATE TYPE "expense_category" AS ENUM (
    'FOOD_AND_DRINKS',
    'GROCERIES',
    'TRANSPORT',
    'TRAVEL',
    'STAY',
    'RENT',
    'UTILITIES',
    'ENTERTAINMENT',
    'SHOPPING',
    'HEALTH',
    'GIFTS',
    'OTHER'
);

CREATE TYPE "split_method" AS ENUM ('EQUAL', 'EXACT', 'PERCENTAGE');

CREATE TABLE "expense" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "group_id" UUID NOT NULL,
    "payer_user_id" TEXT NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "expense_date" DATE NOT NULL,
    "category" "expense_category" NOT NULL,
    "description" VARCHAR(140) NOT NULL,
    "split_method" "split_method" NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "deleted_by" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "expense_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "expense_amount_paise_check" CHECK ("amount_paise" BETWEEN 1 AND 100000000),
    CONSTRAINT "expense_description_len_check" CHECK (char_length(btrim("description")) BETWEEN 1 AND 140),
    CONSTRAINT "expense_version_check" CHECK ("version" >= 1)
);

CREATE TABLE "expense_split" (
    "expense_id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "user_id" TEXT NOT NULL,
    "share_paise" INTEGER NOT NULL,
    "input_bp" INTEGER,
    "input_paise" INTEGER,

    CONSTRAINT "expense_split_pkey" PRIMARY KEY ("expense_id", "user_id"),
    CONSTRAINT "expense_split_share_paise_check" CHECK ("share_paise" >= 1),
    CONSTRAINT "expense_split_input_bp_check" CHECK ("input_bp" IS NULL OR ("input_bp" BETWEEN 1 AND 10000)),
    CONSTRAINT "expense_split_input_paise_check" CHECK ("input_paise" IS NULL OR "input_paise" >= 1)
);

-- Composite unique target & indexes (§12.6, §12.7)
CREATE UNIQUE INDEX "expense_id_group_id_key" ON "expense"("id", "group_id");
CREATE INDEX "expense_group_id_expense_date_live_idx"
    ON "expense"("group_id", "expense_date" DESC)
    WHERE "deleted_at" IS NULL;
CREATE INDEX "expense_group_id_payer_user_id_idx" ON "expense"("group_id", "payer_user_id");
CREATE INDEX "expense_split_user_id_idx" ON "expense_split"("user_id");

-- Foreign keys (ON DELETE RESTRICT, composite FKs to group_member and expense, §12.2, §12.6, §12.7)
ALTER TABLE "expense" ADD CONSTRAINT "expense_group_id_fkey"
    FOREIGN KEY ("group_id") REFERENCES "expense_group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "expense" ADD CONSTRAINT "expense_group_id_payer_user_id_fkey"
    FOREIGN KEY ("group_id", "payer_user_id") REFERENCES "group_member"("group_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "expense" ADD CONSTRAINT "expense_created_by_fkey"
    FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "expense" ADD CONSTRAINT "expense_updated_by_fkey"
    FOREIGN KEY ("updated_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "expense" ADD CONSTRAINT "expense_deleted_by_fkey"
    FOREIGN KEY ("deleted_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "expense_split" ADD CONSTRAINT "expense_split_expense_id_group_id_fkey"
    FOREIGN KEY ("expense_id", "group_id") REFERENCES "expense"("id", "group_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "expense_split" ADD CONSTRAINT "expense_split_group_id_user_id_fkey"
    FOREIGN KEY ("group_id", "user_id") REFERENCES "group_member"("group_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- INV-2: split sum = expense amount (deferred constraint trigger checked at COMMIT, §12.13)
CREATE FUNCTION assert_split_sum(p_expense uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_amount integer;
  v_deleted timestamptz;
  v_sum bigint;
BEGIN
  SELECT amount_paise, deleted_at INTO v_amount, v_deleted
  FROM "expense"
  WHERE id = p_expense;

  IF NOT FOUND OR v_deleted IS NOT NULL THEN
    RETURN;
  END IF;

  SELECT COALESCE(SUM(share_paise), 0) INTO v_sum
  FROM "expense_split"
  WHERE expense_id = p_expense;

  IF v_sum <> v_amount THEN
    RAISE EXCEPTION 'INV-2 violated: expense % shares % <> amount %', p_expense, v_sum, v_amount;
  END IF;
END $$;

CREATE FUNCTION trg_split_sum_split() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM assert_split_sum(COALESCE(NEW.expense_id, OLD.expense_id));
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER split_sum_on_split
  AFTER INSERT OR UPDATE OR DELETE ON "expense_split"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION trg_split_sum_split();

CREATE FUNCTION trg_split_sum_expense() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM assert_split_sum(NEW.id);
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER split_sum_on_expense
  AFTER INSERT OR UPDATE ON "expense"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION trg_split_sum_expense();
