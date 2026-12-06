-- E-mail marketing, stage 2: campaigns and their recipients, the connection's
-- PAUSED status and the day MillionSend's quota ends. New tables, two new
-- nullable columns and an enum value: going back is dropping the tables, the
-- columns and the two new enums (a value cannot leave an enum; a connection
-- still PAUSED would be set ACTIVE first).

-- CreateEnum
CREATE TYPE "email_campaign_status" AS ENUM ('DRAFT', 'SCHEDULED', 'SENDING', 'PAUSED', 'COMPLETED', 'CANCELED');

-- CreateEnum
CREATE TYPE "email_recipient_status" AS ENUM ('QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'BOUNCED', 'COMPLAINED', 'FAILED', 'SUPPRESSED', 'SKIPPED');

-- AlterEnum
ALTER TYPE "email_connection_status" ADD VALUE 'PAUSED';

-- AlterTable
ALTER TABLE "millionsend_connector_auth" ADD COLUMN     "paused_reason" TEXT,
ADD COLUMN     "quota_resets_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "email_campaign" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "subject" TEXT,
    "preheader" TEXT,
    "cta_url" TEXT,
    "html" TEXT,
    "ab_group_id" TEXT,
    "ab_group_name" TEXT,
    "ab_label" TEXT,
    "status" "email_campaign_status" NOT NULL DEFAULT 'DRAFT',
    "paused_reason" TEXT,
    "scheduled_at" TIMESTAMP(3),
    "started_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_campaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_campaign_recipient" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "ab_group_id" TEXT,
    "email" TEXT NOT NULL,
    "status" "email_recipient_status" NOT NULL DEFAULT 'QUEUED',
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "provider_email_id" TEXT,
    "sent_at" TIMESTAMP(3),
    "delivered_at" TIMESTAMP(3),
    "opened_at" TIMESTAMP(3),
    "clicked_at" TIMESTAMP(3),
    "bounced_at" TIMESTAMP(3),
    "complained_at" TIMESTAMP(3),
    "unsubscribed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_campaign_recipient_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "email_campaign_account_id_created_at_idx" ON "email_campaign"("account_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "email_campaign_template_id_idx" ON "email_campaign"("template_id");

-- CreateIndex
CREATE INDEX "email_campaign_ab_group_id_idx" ON "email_campaign"("ab_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "email_campaign_id_account_id_key" ON "email_campaign"("id", "account_id");

-- CreateIndex
CREATE INDEX "email_campaign_recipient_status_campaign_id_idx" ON "email_campaign_recipient"("status", "campaign_id");

-- CreateIndex
CREATE INDEX "email_campaign_recipient_campaign_id_id_idx" ON "email_campaign_recipient"("campaign_id", "id");

-- CreateIndex
CREATE INDEX "email_campaign_recipient_contact_id_idx" ON "email_campaign_recipient"("contact_id");

-- CreateIndex
CREATE INDEX "email_campaign_recipient_account_id_sent_at_idx" ON "email_campaign_recipient"("account_id", "sent_at");

-- CreateIndex
CREATE UNIQUE INDEX "email_campaign_recipient_campaign_id_contact_id_key" ON "email_campaign_recipient"("campaign_id", "contact_id");

-- CreateIndex
CREATE UNIQUE INDEX "email_template_id_account_id_key" ON "email_template"("id", "account_id");

-- AddForeignKey
ALTER TABLE "email_campaign" ADD CONSTRAINT "email_campaign_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_campaign" ADD CONSTRAINT "email_campaign_template_id_account_id_fkey" FOREIGN KEY ("template_id", "account_id") REFERENCES "email_template"("id", "account_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_campaign_recipient" ADD CONSTRAINT "email_campaign_recipient_campaign_id_account_id_fkey" FOREIGN KEY ("campaign_id", "account_id") REFERENCES "email_campaign"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_campaign_recipient" ADD CONSTRAINT "email_campaign_recipient_contact_id_account_id_fkey" FOREIGN KEY ("contact_id", "account_id") REFERENCES "contact"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written: Prisma cannot model partial indexes nor CHECKs. Each one has
-- a `///` note in schema.prisma.

-- A contact is in one variation of a test only: the database decides, so two
-- variations saved at the same time cannot both take it.
CREATE UNIQUE INDEX "email_campaign_recipient_ab_key"
  ON "email_campaign_recipient"("ab_group_id", "contact_id")
  WHERE "ab_group_id" IS NOT NULL;

-- One campaign per letter of a test.
CREATE UNIQUE INDEX "email_campaign_ab_label_key"
  ON "email_campaign"("ab_group_id", "ab_label")
  WHERE "ab_group_id" IS NOT NULL;

-- What the loop promotes each minute.
CREATE INDEX "email_campaign_scheduled_idx"
  ON "email_campaign"("scheduled_at")
  WHERE "status" = 'SCHEDULED';

ALTER TABLE "email_campaign" ADD CONSTRAINT "email_campaign_scheduled_chk"
  CHECK ("status" <> 'SCHEDULED' OR "scheduled_at" IS NOT NULL);

-- Out of DRAFT a campaign sends its own copy of the template (a draft
-- canceled never had one).
ALTER TABLE "email_campaign" ADD CONSTRAINT "email_campaign_copy_chk"
  CHECK ("status" IN ('DRAFT', 'CANCELED') OR ("subject" IS NOT NULL AND "cta_url" IS NOT NULL AND "html" IS NOT NULL));

ALTER TABLE "email_campaign" ADD CONSTRAINT "email_campaign_ab_chk"
  CHECK (
    ("ab_group_id" IS NULL AND "ab_group_name" IS NULL AND "ab_label" IS NULL)
    OR ("ab_group_id" IS NOT NULL AND "ab_group_name" IS NOT NULL AND "ab_label" IN ('A', 'B', 'C', 'D'))
  );
