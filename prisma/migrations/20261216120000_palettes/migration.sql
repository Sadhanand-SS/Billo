-- Phase 9 Migration: Custom User Palettes (§12.11)

CREATE TABLE "palette" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_user_id" TEXT NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "seeds" JSONB NOT NULL,
    "retired_seeds" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "config_version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "palette_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "palette_name_len_check" CHECK (char_length(btrim("name")) BETWEEN 1 AND 40),
    CONSTRAINT "palette_seeds_array_check" CHECK (jsonb_typeof("seeds") = 'array'),
    CONSTRAINT "palette_retired_seeds_array_check" CHECK (jsonb_typeof("retired_seeds") = 'array'),
    CONSTRAINT "palette_config_version_check" CHECK ("config_version" >= 1)
);

CREATE INDEX "palette_owner_user_id_idx" ON "palette"("owner_user_id");
CREATE UNIQUE INDEX "palette_owner_lower_name_key"
    ON "palette"("owner_user_id", LOWER(btrim("name")));

ALTER TABLE "palette" ADD CONSTRAINT "palette_owner_user_id_fkey"
    FOREIGN KEY ("owner_user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
