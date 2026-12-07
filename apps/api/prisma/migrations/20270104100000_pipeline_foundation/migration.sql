-- CreateEnum
CREATE TYPE "pipeline_stage_kind" AS ENUM ('ENTRY', 'CUSTOM', 'EXIT');

-- CreateEnum
CREATE TYPE "deal_status" AS ENUM ('OPEN', 'WON', 'LOST');

-- CreateTable
CREATE TABLE "pipeline_group" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" "tag_color" NOT NULL,
    "emoji" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pipeline_group_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pipeline" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pipeline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pipeline_stage" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "pipeline_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" "tag_color" NOT NULL,
    "kind" "pipeline_stage_kind" NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pipeline_stage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "pipeline_id" TEXT NOT NULL,
    "stage_id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "status" "deal_status" NOT NULL DEFAULT 'OPEN',
    "position" TEXT NOT NULL,
    "stage_entered_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reopen_stage_id" TEXT,
    "lost_reason" TEXT,
    "closed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal_tag" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "deal_id" TEXT NOT NULL,
    "tag_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deal_tag_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pipeline_group_account_id_position_idx" ON "pipeline_group"("account_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "pipeline_group_id_account_id_key" ON "pipeline_group"("id", "account_id");

-- CreateIndex
CREATE INDEX "pipeline_group_id_idx" ON "pipeline"("group_id");

-- CreateIndex
CREATE UNIQUE INDEX "pipeline_id_account_id_key" ON "pipeline"("id", "account_id");

-- CreateIndex
CREATE UNIQUE INDEX "pipeline_stage_id_pipeline_id_account_id_key" ON "pipeline_stage"("id", "pipeline_id", "account_id");

-- CreateIndex
CREATE INDEX "deal_stage_id_stage_entered_at_idx" ON "deal"("stage_id", "stage_entered_at");

-- CreateIndex
CREATE INDEX "deal_pipeline_id_status_idx" ON "deal"("pipeline_id", "status");

-- CreateIndex
CREATE INDEX "deal_contact_id_idx" ON "deal"("contact_id");

-- CreateIndex
CREATE INDEX "deal_reopen_stage_id_idx" ON "deal"("reopen_stage_id");

-- CreateIndex
CREATE UNIQUE INDEX "deal_id_account_id_key" ON "deal"("id", "account_id");

-- CreateIndex
CREATE UNIQUE INDEX "deal_stage_id_position_key" ON "deal"("stage_id", "position");

-- CreateIndex
CREATE INDEX "deal_tag_tag_id_idx" ON "deal_tag"("tag_id");

-- CreateIndex
CREATE UNIQUE INDEX "deal_tag_deal_id_tag_id_key" ON "deal_tag"("deal_id", "tag_id");

-- AddForeignKey
ALTER TABLE "pipeline_group" ADD CONSTRAINT "pipeline_group_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pipeline" ADD CONSTRAINT "pipeline_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pipeline" ADD CONSTRAINT "pipeline_group_id_account_id_fkey" FOREIGN KEY ("group_id", "account_id") REFERENCES "pipeline_group"("id", "account_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pipeline_stage" ADD CONSTRAINT "pipeline_stage_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pipeline_stage" ADD CONSTRAINT "pipeline_stage_pipeline_id_account_id_fkey" FOREIGN KEY ("pipeline_id", "account_id") REFERENCES "pipeline"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal" ADD CONSTRAINT "deal_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal" ADD CONSTRAINT "deal_pipeline_id_account_id_fkey" FOREIGN KEY ("pipeline_id", "account_id") REFERENCES "pipeline"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal" ADD CONSTRAINT "deal_stage_id_pipeline_id_account_id_fkey" FOREIGN KEY ("stage_id", "pipeline_id", "account_id") REFERENCES "pipeline_stage"("id", "pipeline_id", "account_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal" ADD CONSTRAINT "deal_reopen_stage_id_fkey" FOREIGN KEY ("reopen_stage_id") REFERENCES "pipeline_stage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal" ADD CONSTRAINT "deal_contact_id_account_id_fkey" FOREIGN KEY ("contact_id", "account_id") REFERENCES "contact"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_tag" ADD CONSTRAINT "deal_tag_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_tag" ADD CONSTRAINT "deal_tag_deal_id_account_id_fkey" FOREIGN KEY ("deal_id", "account_id") REFERENCES "deal"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_tag" ADD CONSTRAINT "deal_tag_tag_id_account_id_fkey" FOREIGN KEY ("tag_id", "account_id") REFERENCES "tag"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================
-- Hand-written: what Prisma cannot express.
-- ============================================================

-- A position is a fractional key compared byte by byte, so the order is the
-- same in SQL and in `deal-position.ts`. The unique index above follows it.
ALTER TABLE "deal" ALTER COLUMN "position" TYPE TEXT COLLATE "C";

-- One default group per account; one name per account, whatever its case.
CREATE UNIQUE INDEX "pipeline_group_default_key" ON "pipeline_group"("account_id") WHERE "is_default";
CREATE UNIQUE INDEX "pipeline_group_name_key" ON "pipeline_group"("account_id", lower("name"));
CREATE UNIQUE INDEX "pipeline_name_key" ON "pipeline"("account_id", lower("name"));

-- One Base (ENTRY) and one Concluído (EXIT) per pipeline; Base is the first.
CREATE UNIQUE INDEX "pipeline_stage_entry_key" ON "pipeline_stage"("pipeline_id") WHERE "kind" = 'ENTRY';
CREATE UNIQUE INDEX "pipeline_stage_exit_key" ON "pipeline_stage"("pipeline_id") WHERE "kind" = 'EXIT';
ALTER TABLE "pipeline_stage" ADD CONSTRAINT "pipeline_stage_entry_first_chk"
  CHECK ("kind" <> 'ENTRY' OR "position" = 0);

-- Deferred, so a reorder can swap two positions inside one transaction.
ALTER TABLE "pipeline_stage" ADD CONSTRAINT "pipeline_stage_position_key"
  UNIQUE ("pipeline_id", "position") DEFERRABLE INITIALLY DEFERRED;

-- A closed deal has its date; only a lost one has a reason.
ALTER TABLE "deal" ADD CONSTRAINT "deal_closed_chk"
  CHECK (("status" = 'OPEN') = ("closed_at" IS NULL));
ALTER TABLE "deal" ADD CONSTRAINT "deal_lost_reason_chk"
  CHECK ("lost_reason" IS NULL OR ("status" = 'LOST' AND char_length("lost_reason") <= 120));

-- A contact deleted for good leaves every pipeline. One merged into another
-- (`merge_contacts` sets `merged_into_id` with `deleted_at`, in one UPDATE)
-- hands its deals to the contact that stays.
CREATE FUNCTION contact_deals() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path FROM CURRENT
AS $$
BEGIN
  IF NEW.merged_into_id IS NOT NULL THEN
    -- The contact that stays is locked while the deals move: a delete of it
    -- running now waits for this one (and its trigger takes them), or ran
    -- first, and then the deals go with this contact. NO KEY UPDATE, the lock
    -- `merge_contacts` takes on it next anyway: two merges into one contact
    -- wait for each other instead of deadlocking on an upgrade.
    PERFORM 1 FROM contact
    WHERE id = NEW.merged_into_id AND deleted_at IS NULL
    FOR NO KEY UPDATE;
    IF FOUND THEN
      UPDATE deal SET contact_id = NEW.merged_into_id, updated_at = now()
      WHERE contact_id = NEW.id;
      RETURN NULL;
    END IF;
  END IF;
  DELETE FROM deal WHERE contact_id = NEW.id;
  RETURN NULL;
END;
$$;

CREATE TRIGGER contact_deals
  AFTER UPDATE OF deleted_at ON contact
  FOR EACH ROW
  WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
  EXECUTE FUNCTION contact_deals();
