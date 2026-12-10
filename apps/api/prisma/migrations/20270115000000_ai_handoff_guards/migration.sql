-- Hand-written: an agent has one open handoff per chat and per deal. Two
-- calls at the same time used to pass the read in the use case and leave two
-- rows, and two notices.
CREATE UNIQUE INDEX "ai_action_open_handoff_chat" ON "ai_action"("agent_id", "chat_id") WHERE "status" = 'HANDOFF_OPEN' AND "chat_id" IS NOT NULL;
CREATE UNIQUE INDEX "ai_action_open_handoff_deal" ON "ai_action"("agent_id", "deal_id") WHERE "status" = 'HANDOFF_OPEN' AND "deal_id" IS NOT NULL;

-- Hand-written: only what the account sends has an agent behind it, as it
-- already was for the user (`sent_by_user_id`).
ALTER TABLE "message" DROP CONSTRAINT "message_outbound_chk";
ALTER TABLE "message" ADD CONSTRAINT "message_outbound_chk" CHECK ("type" = 'OUTBOUND' OR ("status" IS NULL AND "source" IS NULL AND "sent_by_user_id" IS NULL AND "sent_by_agent_id" IS NULL AND "wa_message_id" IS NOT NULL));
