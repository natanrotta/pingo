-- E-mail marketing, stage 1: the account's MillionSend connection and its HTML
-- templates. New tables only; going back is dropping both and the enum.

-- CreateEnum
CREATE TYPE "email_connection_status" AS ENUM ('ACTIVE', 'INVALID');

-- CreateTable
CREATE TABLE "millionsend_connector_auth" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "api_key_encrypted" TEXT NOT NULL,
    "api_key_last4" TEXT NOT NULL,
    "from_name" TEXT NOT NULL,
    "from_email" TEXT NOT NULL,
    "reply_to" TEXT,
    "domain" TEXT NOT NULL,
    "provider_domain_id" TEXT NOT NULL,
    "domain_verified_at" TIMESTAMP(3),
    "daily_limit" INTEGER NOT NULL DEFAULT 100,
    "status" "email_connection_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "millionsend_connector_auth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_template" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "preheader" TEXT,
    "cta_url" TEXT NOT NULL,
    "html" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "email_template_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "millionsend_connector_auth_account_id_key" ON "millionsend_connector_auth"("account_id");

-- CreateIndex
CREATE INDEX "email_template_account_id_updated_at_idx" ON "email_template"("account_id", "updated_at" DESC);

-- AddForeignKey
ALTER TABLE "millionsend_connector_auth" ADD CONSTRAINT "millionsend_connector_auth_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_template" ADD CONSTRAINT "email_template_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
