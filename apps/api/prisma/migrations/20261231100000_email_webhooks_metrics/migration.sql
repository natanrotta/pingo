-- E-mail marketing, stage 3: Pingo's own signed webhook at MillionSend, the
-- events it delivers (once each) and what they say about each recipient.
-- Going back is dropping the new table, the index and the columns: nothing
-- else reads them.

-- AlterTable: the webhook (its secret sealed for the account, like the key),
-- the last event, and MillionSend's last deliverability alert.
ALTER TABLE "millionsend_connector_auth"
    ADD COLUMN "webhook_id" TEXT,
    ADD COLUMN "webhook_secret_encrypted" TEXT,
    ADD COLUMN "webhook_registered_at" TIMESTAMP(3),
    ADD COLUMN "webhook_error" TEXT,
    ADD COLUMN "last_event_at" TIMESTAMP(3),
    ADD COLUMN "deliverability_alert" JSONB,
    ADD COLUMN "deliverability_alert_at" TIMESTAMP(3);

-- AlterTable: an open recorded only because of a click (MillionSend stamps it
-- 1 ms before the click), taken back with the click when a machine made it.
ALTER TABLE "email_campaign_recipient"
    ADD COLUMN "opened_by_click" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex: an event finds its recipient by MillionSend's id of the e-mail.
CREATE UNIQUE INDEX "email_campaign_recipient_account_id_provider_email_id_key" ON "email_campaign_recipient"("account_id", "provider_email_id");

-- CreateTable: the deliveries already applied, by their `webhook-id`
-- (MillionSend delivers at least once). Pruned after 30 days.
CREATE TABLE "email_webhook_event" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "webhook_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_webhook_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "email_webhook_event_account_id_webhook_id_key" ON "email_webhook_event"("account_id", "webhook_id");

-- CreateIndex
CREATE INDEX "email_webhook_event_received_at_idx" ON "email_webhook_event"("received_at");

-- AddForeignKey
ALTER TABLE "email_webhook_event" ADD CONSTRAINT "email_webhook_event_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
