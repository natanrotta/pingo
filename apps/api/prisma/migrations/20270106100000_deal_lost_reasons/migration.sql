-- Lost reasons become options of the account, picked from a list. A deal keeps
-- the label it was lost with in `deal.lost_reason` (unchanged), so a reason
-- renamed or deleted later never rewrites a closed deal.

-- CreateTable
CREATE TABLE "deal_lost_reason" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "deal_lost_reason_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "deal_lost_reason_account_id_label_idx" ON "deal_lost_reason"("account_id", "label");

-- AddForeignKey
ALTER TABLE "deal_lost_reason" ADD CONSTRAINT "deal_lost_reason_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================
-- Hand-written: what Prisma cannot express.
-- ============================================================

-- One live label per account, whatever its case; a deleted one frees it.
CREATE UNIQUE INDEX "deal_lost_reason_label_key" ON "deal_lost_reason"("account_id", lower("label"))
  WHERE "deleted_at" IS NULL;

-- Never blank (the API trims it first).
ALTER TABLE "deal_lost_reason" ADD CONSTRAINT "deal_lost_reason_label_chk"
  CHECK (char_length(btrim("label")) > 0);
