-- AlterTable
ALTER TABLE "expense"
ADD COLUMN "archived_at" TIMESTAMPTZ(6),
ADD COLUMN "archived_by" TEXT;

-- CreateIndex
CREATE INDEX "expense_group_id_archived_at_idx" ON "expense"("group_id", "archived_at");

-- AddForeignKey
ALTER TABLE "expense" ADD CONSTRAINT "expense_archived_by_fkey" FOREIGN KEY ("archived_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
