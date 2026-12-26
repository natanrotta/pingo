-- What each recipient did with its e-mail, one row per event.
CREATE TABLE "email_recipient_event" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "recipient_id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "link" TEXT,
    "reason" TEXT,
    "implied" BOOLEAN NOT NULL DEFAULT false,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "told_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_recipient_event_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "email_recipient_event_type_chk" CHECK ("type" IN ('SENT', 'DELIVERED', 'OPENED', 'CLICKED', 'BOUNCED', 'COMPLAINED', 'UNSUBSCRIBED'))
);

CREATE UNIQUE INDEX "email_recipient_event_recipient_id_type_occurred_at_key" ON "email_recipient_event"("recipient_id", "type", "occurred_at");

-- Only an open and a click happen again.
CREATE UNIQUE INDEX "email_recipient_event_once_key" ON "email_recipient_event"("recipient_id", "type") WHERE "type" NOT IN ('OPENED', 'CLICKED');

-- Its recipient is what it goes with: the campaign, the contact and the
-- account of a recipient never change.
ALTER TABLE "email_recipient_event" ADD CONSTRAINT "email_recipient_event_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "email_campaign_recipient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- What is known of the e-mails sent before this table: the first of each.
INSERT INTO "email_recipient_event" ("account_id", "campaign_id", "recipient_id", "contact_id", "type", "reason", "implied", "occurred_at", "told_at")
SELECT r."account_id", r."campaign_id", r."id", r."contact_id", e."type", e."reason", e."implied", e."at", now()
FROM "email_campaign_recipient" r
CROSS JOIN LATERAL (VALUES
    ('SENT', r."sent_at", NULL, false),
    ('DELIVERED', r."delivered_at", NULL, false),
    ('OPENED', r."opened_at", NULL, r."opened_by_click"),
    ('CLICKED', r."clicked_at", NULL, false),
    ('BOUNCED', r."bounced_at", substring(r."error" FROM '^bounce_(.*)$'), false),
    ('COMPLAINED', r."complained_at", NULL, false),
    ('UNSUBSCRIBED', r."unsubscribed_at", NULL, false)
) AS e("type", "at", "reason", "implied")
WHERE e."at" IS NOT NULL;

-- What the account's log tells and does not keep (`email.*`), as the messages.
CREATE INDEX "account_event_email_idx" ON "account_event"("created_at") WHERE "type" LIKE 'email.%';
