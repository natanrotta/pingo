-- The WhatsApp notices of Ações da IA: the notifier (a session of the connector that is
-- no device of the account), the user's verified number and the approval message.
-- Additive: the running connector reads none of it, and `is_notifier` defaults to false.
-- Rollback: drop table "ai_notification_settings"; drop the two indexes; drop the columns
-- "device"."is_notifier" (delete the notifier rows first: they would become devices) and
-- "ai_action"."notice_message_id".

-- AlterTable
ALTER TABLE "device" ADD COLUMN     "is_notifier" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ai_action" ADD COLUMN     "notice_message_id" TEXT;

-- CreateTable
CREATE TABLE "ai_notification_settings" (
    "account_id" TEXT NOT NULL,
    "phone" TEXT,
    "phone_verified_at" TIMESTAMP(3),
    "user_id" TEXT,
    "pending_phone" TEXT,
    "verify_code_hash" TEXT,
    "verify_expires_at" TIMESTAMP(3),
    "verify_sent_at" TIMESTAMP(3),
    "verify_attempts" INTEGER NOT NULL DEFAULT 0,
    "approvals_on" BOOLEAN NOT NULL DEFAULT true,
    "handoffs_on" BOOLEAN NOT NULL DEFAULT true,
    "body" TEXT,
    "yes_word" TEXT,
    "no_word" TEXT,
    "reply_cursor" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_notification_settings_pkey" PRIMARY KEY ("account_id")
);

-- AddForeignKey
ALTER TABLE "ai_notification_settings" ADD CONSTRAINT "ai_notification_settings_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_notification_settings" ADD CONSTRAINT "ai_notification_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-written: one notifier per account, and only an unofficial session can be one.
CREATE UNIQUE INDEX "device_notifier_key" ON "device"("account_id") WHERE "is_notifier";
ALTER TABLE "device" ADD CONSTRAINT "device_notifier_chk" CHECK (NOT "is_notifier" OR "type" = 'WHATSAPP');

-- Hand-written: an answer that quotes a notice finds its request.
CREATE INDEX "ai_action_notice_idx" ON "ai_action"("account_id", "notice_message_id") WHERE "notice_message_id" IS NOT NULL;

-- Hand-written: a verified number has its moment, and the wrong codes are counted from zero.
ALTER TABLE "ai_notification_settings" ADD CONSTRAINT "ai_notification_verified_chk" CHECK (("phone" IS NULL) = ("phone_verified_at" IS NULL));
ALTER TABLE "ai_notification_settings" ADD CONSTRAINT "ai_notification_attempts_chk" CHECK ("verify_attempts" >= 0);
