-- CreateEnum
CREATE TYPE "crm_event_type" AS ENUM ('DEAL_CREATED', 'ASSIGNED', 'PASSED_ON', 'CHAT_STARTED', 'STAGE_MOVED', 'WON', 'LOST', 'REOPENED', 'ACTION_REQUIRED', 'ACTION_RESOLVED', 'ACTION_FAILED', 'REMOVED');

-- CreateEnum
CREATE TYPE "ai_action_mode" AS ENUM ('DIRECT', 'APPROVAL', 'HANDOFF');

-- CreateEnum
CREATE TYPE "ai_action_status" AS ENUM ('EXECUTED', 'PENDING', 'APPROVED', 'REFUSED', 'FAILED', 'BLOCKED', 'HANDOFF_OPEN', 'HANDOFF_ASSUMED');

-- CreateEnum
CREATE TYPE "ai_action_via" AS ENUM ('DASHBOARD', 'WHATSAPP');

-- AlterTable
ALTER TABLE "chat" ADD COLUMN     "assignee_agent_id" TEXT,
ADD COLUMN     "assignee_user_id" TEXT;

-- AlterTable
ALTER TABLE "deal" ADD COLUMN     "assignee_agent_id" TEXT,
ADD COLUMN     "assignee_user_id" TEXT;

-- AlterTable
ALTER TABLE "message" ADD COLUMN     "sent_by_agent_id" TEXT;

-- CreateTable
CREATE TABLE "crm_event" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "deal_id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "type" "crm_event_type" NOT NULL,
    "actor_user_id" TEXT,
    "actor_agent_id" TEXT,
    "source" TEXT NOT NULL,
    "ai_action_id" TEXT,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crm_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_action" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "token_id" TEXT,
    "kind" TEXT NOT NULL,
    "mode" "ai_action_mode" NOT NULL,
    "status" "ai_action_status" NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "reason" TEXT,
    "args" JSONB NOT NULL DEFAULT '{}',
    "dedupe_hash" TEXT,
    "chat_id" TEXT,
    "deal_id" TEXT,
    "contact_id" TEXT,
    "campaign_id" TEXT,
    "pipeline_id" TEXT,
    "target_type" TEXT,
    "target_label" TEXT,
    "body" JSONB,
    "result" JSONB,
    "error" TEXT,
    "decided_via" "ai_action_via",
    "decided_by_user_id" TEXT,
    "decided_at" TIMESTAMP(3),
    "code" CHAR(4) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_action_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_action_event" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "action_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "detail" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_action_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crm_event_account_id_deal_id_occurred_at_id_idx" ON "crm_event"("account_id", "deal_id", "occurred_at" DESC, "id");

-- CreateIndex
CREATE INDEX "ai_action_account_id_created_at_id_idx" ON "ai_action"("account_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "ai_action_account_id_status_idx" ON "ai_action"("account_id", "status");

-- CreateIndex
CREATE INDEX "ai_action_account_id_agent_id_idx" ON "ai_action"("account_id", "agent_id");

-- CreateIndex
CREATE INDEX "ai_action_account_id_deal_id_idx" ON "ai_action"("account_id", "deal_id");

-- CreateIndex
CREATE INDEX "ai_action_account_id_chat_id_idx" ON "ai_action"("account_id", "chat_id");

-- CreateIndex
CREATE UNIQUE INDEX "ai_action_id_account_id_key" ON "ai_action"("id", "account_id");

-- CreateIndex
CREATE INDEX "ai_action_event_action_id_created_at_idx" ON "ai_action_event"("action_id", "created_at");

-- CreateIndex
CREATE INDEX "chat_account_id_assignee_agent_id_idx" ON "chat"("account_id", "assignee_agent_id");

-- CreateIndex
CREATE INDEX "deal_account_id_assignee_agent_id_idx" ON "deal"("account_id", "assignee_agent_id");

-- AddForeignKey
ALTER TABLE "chat" ADD CONSTRAINT "chat_assignee_agent_id_account_id_fkey" FOREIGN KEY ("assignee_agent_id", "account_id") REFERENCES "agent"("id", "account_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat" ADD CONSTRAINT "chat_assignee_user_id_fkey" FOREIGN KEY ("assignee_user_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal" ADD CONSTRAINT "deal_assignee_agent_id_account_id_fkey" FOREIGN KEY ("assignee_agent_id", "account_id") REFERENCES "agent"("id", "account_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal" ADD CONSTRAINT "deal_assignee_user_id_fkey" FOREIGN KEY ("assignee_user_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_event" ADD CONSTRAINT "crm_event_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_action" ADD CONSTRAINT "ai_action_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_action" ADD CONSTRAINT "ai_action_agent_id_account_id_fkey" FOREIGN KEY ("agent_id", "account_id") REFERENCES "agent"("id", "account_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_action_event" ADD CONSTRAINT "ai_action_event_action_id_account_id_fkey" FOREIGN KEY ("action_id", "account_id") REFERENCES "ai_action"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: a chat or a deal is with the user, with an agent or with nobody.
ALTER TABLE "chat" ADD CONSTRAINT "chat_assignee_chk" CHECK (num_nonnulls("assignee_user_id", "assignee_agent_id") <= 1);
ALTER TABLE "deal" ADD CONSTRAINT "deal_assignee_chk" CHECK (num_nonnulls("assignee_user_id", "assignee_agent_id") <= 1);

-- Hand-written: an event has at most one author; none is Pingo or the contact.
ALTER TABLE "crm_event" ADD CONSTRAINT "crm_event_actor_chk" CHECK (num_nonnulls("actor_user_id", "actor_agent_id") <= 1);
ALTER TABLE "crm_event" ADD CONSTRAINT "crm_event_source_chk" CHECK ("source" IN ('dashboard', 'mcp', 'api', 'import', 'system'));

-- Hand-written: an agent has one pending request for the same thing (P2).
CREATE UNIQUE INDEX "ai_action_pending_dedupe" ON "ai_action"("agent_id", "dedupe_hash") WHERE "status" = 'PENDING' AND "dedupe_hash" IS NOT NULL;

-- Hand-written: a decision has its channel and its time together.
ALTER TABLE "ai_action" ADD CONSTRAINT "ai_action_decided_chk" CHECK (("decided_via" IS NULL) = ("decided_at" IS NULL));

-- Hand-written: the first message of a person's chat is "chat started" in the
-- history of the contact's open deals, whoever wrote it: the contact (the
-- connector stores it), the user or an agent. `message_live_chat` (BEFORE
-- INSERT) holds the chat's row, so two first messages never both count. A
-- message older than a day is history being imported, not a chat starting.
CREATE FUNCTION public.message_chat_started() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  c record;
BEGIN
  SELECT contact_id, is_group, type INTO c FROM chat WHERE id = NEW.chat_id;
  IF c.contact_id IS NULL OR c.is_group THEN
    RETURN NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM message WHERE chat_id = NEW.chat_id AND id <> NEW.id) THEN
    RETURN NULL;
  END IF;
  INSERT INTO crm_event (id, account_id, deal_id, contact_id, type, actor_user_id, actor_agent_id, source, payload, occurred_at)
  SELECT gen_random_uuid()::text, d.account_id, d.id, d.contact_id, 'CHAT_STARTED',
         CASE WHEN NEW.sent_by_agent_id IS NULL THEN NEW.sent_by_user_id END,
         NEW.sent_by_agent_id,
         CASE WHEN NEW.source::text IN ('dashboard', 'mcp', 'api') THEN NEW.source::text ELSE 'system' END,
         jsonb_build_object(
           'by', CASE WHEN NEW.type = 'INBOUND' THEN 'contact'
                      WHEN NEW.sent_by_agent_id IS NOT NULL THEN 'agent'
                      WHEN NEW.sent_by_user_id IS NOT NULL THEN 'user'
                      ELSE 'device' END,
           'channel', c.type::text,
           'chat_id', NEW.chat_id),
         NEW.occurred_at
    FROM deal d
   WHERE d.contact_id = c.contact_id AND d.account_id = NEW.account_id AND d.status = 'OPEN';
  RETURN NULL;
END $$;

CREATE TRIGGER message_chat_started AFTER INSERT ON public.message FOR EACH ROW WHEN ((new.occurred_at > (now() - '1 day'::interval))) EXECUTE FUNCTION public.message_chat_started();
