-- CreateEnum
CREATE TYPE "pipeline_webhook_mode" AS ENUM ('CONTACT', 'CONTACT_AND_DEAL');

-- AlterEnum
ALTER TYPE "contact_source" ADD VALUE 'WEBHOOK';

-- CreateTable
CREATE TABLE "pipeline_webhook" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "pipeline_id" TEXT NOT NULL,
    "public_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mode" "pipeline_webhook_mode" NOT NULL,
    "stage_id" TEXT,
    "field_map" JSONB NOT NULL,
    "contact_tag_ids" TEXT[],
    "deal_tag_ids" TEXT[],
    "reuse_contact" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sealed_token" TEXT,
    "received_count" INTEGER NOT NULL DEFAULT 0,
    "last_received_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pipeline_webhook_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pipeline_webhook_public_id_key" ON "pipeline_webhook"("public_id");

-- CreateIndex
CREATE INDEX "pipeline_webhook_account_id_pipeline_id_idx" ON "pipeline_webhook"("account_id", "pipeline_id");

-- AddForeignKey
ALTER TABLE "pipeline_webhook" ADD CONSTRAINT "pipeline_webhook_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pipeline_webhook" ADD CONSTRAINT "pipeline_webhook_pipeline_id_account_id_fkey" FOREIGN KEY ("pipeline_id", "account_id") REFERENCES "pipeline"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pipeline_webhook" ADD CONSTRAINT "pipeline_webhook_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "pipeline_stage"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Hand-written: a name the dashboard can show, and a field map that is a list.
ALTER TABLE "pipeline_webhook" ADD CONSTRAINT "pipeline_webhook_name_chk" CHECK (char_length(btrim("name")) BETWEEN 1 AND 80);
ALTER TABLE "pipeline_webhook" ADD CONSTRAINT "pipeline_webhook_field_map_chk" CHECK (jsonb_typeof("field_map") = 'array');
