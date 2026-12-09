-- Scheduled messages: a text a user writes for a chat, which Pingo holds and sends at its
-- time through the same send as the dashboard (the `scheduled-message-send` job, one per
-- message and date).
-- Additive: one new table and one type; nothing that runs today reads them.
-- Rollback: drop table "scheduled_message"; drop type "scheduled_message_status". The
-- messages that still waited are lost (the ones already sent are rows of `message`).

-- CreateEnum
CREATE TYPE "scheduled_message_status" AS ENUM ('SCHEDULED', 'SENT', 'FAILED', 'CANCELED');

-- CreateTable
CREATE TABLE "scheduled_message" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "chat_id" TEXT NOT NULL,
    "device_id" TEXT NOT NULL,
    "created_by_user_id" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "scheduled_at" TIMESTAMP(3) NOT NULL,
    "status" "scheduled_message_status" NOT NULL DEFAULT 'SCHEDULED',
    "message_id" TEXT,
    "error" TEXT,
    "claimed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scheduled_message_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "scheduled_message_account_id_idx" ON "scheduled_message"("account_id");

-- CreateIndex
CREATE INDEX "scheduled_message_chat_id_device_id_account_id_idx" ON "scheduled_message"("chat_id", "device_id", "account_id");

-- CreateIndex
CREATE INDEX "scheduled_message_created_by_user_id_idx" ON "scheduled_message"("created_by_user_id");

-- AddForeignKey
ALTER TABLE "scheduled_message" ADD CONSTRAINT "scheduled_message_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey: the chat, in its device and its account, so a row never points across accounts.
ALTER TABLE "scheduled_message" ADD CONSTRAINT "scheduled_message_chat_id_device_id_account_id_fkey" FOREIGN KEY ("chat_id", "device_id", "account_id") REFERENCES "chat"("id", "device_id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_message" ADD CONSTRAINT "scheduled_message_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written from here on (Prisma models none of it).

-- The ones that wait, by their time: what the boot asks the jobs of again.
CREATE INDEX "scheduled_message_due_idx" ON "scheduled_message"("scheduled_at")
  WHERE "status" = 'SCHEDULED';

-- What a chat shows above its composer (waiting or failed), and the count of the cap.
CREATE INDEX "scheduled_message_chat_open_idx" ON "scheduled_message"("chat_id", "scheduled_at")
  WHERE "status" IN ('SCHEDULED', 'FAILED');

-- A text with something written, within what any channel takes.
ALTER TABLE "scheduled_message" ADD CONSTRAINT "scheduled_message_body_chk"
  CHECK ("body" ~ '\S' AND char_length("body") <= 4096);

-- SENT, and only SENT, names the message it became.
ALTER TABLE "scheduled_message" ADD CONSTRAINT "scheduled_message_sent_chk"
  CHECK (("status" = 'SENT') = ("message_id" IS NOT NULL));

-- FAILED, and only FAILED, says why.
ALTER TABLE "scheduled_message" ADD CONSTRAINT "scheduled_message_error_chk"
  CHECK (("status" = 'FAILED') = ("error" IS NOT NULL));

-- Only one that waits is being sent.
ALTER TABLE "scheduled_message" ADD CONSTRAINT "scheduled_message_claim_chk"
  CHECK ("claimed_at" IS NULL OR "status" = 'SCHEDULED');
