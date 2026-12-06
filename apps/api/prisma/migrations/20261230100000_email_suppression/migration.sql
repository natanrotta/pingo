-- E-mail marketing, stage 2 (review 2): the account's suppression list, by
-- address, as the one source of truth of who is never e-mailed again. It
-- replaces `contact.email_unsubscribed_at` (stage 2, review 1), whose marks are
-- carried over: an opt-out now survives the contact being deleted and created
-- again. Going back is adding the column, copying the marks to the contacts
-- with that e-mail and dropping the table.

-- CreateTable
CREATE TABLE "email_suppression" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "source_recipient_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_suppression_pkey" PRIMARY KEY ("id"),
    -- Hand-written: the address is matched as the contacts keep it.
    CONSTRAINT "email_suppression_email_lower_chk" CHECK ("email" = lower("email"))
);

-- CreateIndex
CREATE UNIQUE INDEX "email_suppression_account_id_email_key" ON "email_suppression"("account_id", "email");

-- AddForeignKey
ALTER TABLE "email_suppression" ADD CONSTRAINT "email_suppression_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The opt-outs made so far.
INSERT INTO "email_suppression" ("account_id", "email", "reason", "created_at")
SELECT "account_id", lower("email"), 'unsubscribed', "email_unsubscribed_at"
FROM "contact"
WHERE "email_unsubscribed_at" IS NOT NULL AND "email" IS NOT NULL
ON CONFLICT ("account_id", "email") DO NOTHING;

-- AlterTable
ALTER TABLE "contact" DROP COLUMN "email_unsubscribed_at";
