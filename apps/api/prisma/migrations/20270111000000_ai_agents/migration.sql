-- Agents (Ações da IA), and the token that only authenticates.
-- The token loses its scopes, its device, its recipient limits and the media-by-URL switch
-- (the CHECK `api_token_scopes_chk` goes with its column): what an agent may do is now the
-- agent's policy. Existing tokens become `ALL`: they may connect as any agent.
-- Rollback: drop table "agent"; drop the two columns and the two types; the dropped token
-- columns cannot be restored from this file (their data is gone), only re-added with defaults.
-- CreateEnum
CREATE TYPE "api_token_agent_access" AS ENUM ('ALL', 'SELECTED');

-- CreateEnum
CREATE TYPE "agent_source" AS ENUM ('MCP', 'DASHBOARD');

-- AlterTable
ALTER TABLE "api_token" DROP COLUMN "allow_media_urls",
DROP COLUMN "allowed_recipients",
DROP COLUMN "device_ids",
DROP COLUMN "recipient_rule",
DROP COLUMN "scopes",
ADD COLUMN     "agent_access" "api_token_agent_access" NOT NULL DEFAULT 'ALL',
ADD COLUMN     "agent_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- DropEnum
DROP TYPE "api_token_recipient_rule";

-- CreateTable
CREATE TABLE "agent" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "color" SMALLINT NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "source" "agent_source" NOT NULL,
    "policy" JSONB NOT NULL DEFAULT '{}',
    "response_webhook_url" TEXT,
    "response_webhook_secret" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "agent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agent_account_id_created_at_idx" ON "agent"("account_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "agent_id_account_id_key" ON "agent"("id", "account_id");

-- AddForeignKey
ALTER TABLE "agent" ADD CONSTRAINT "agent_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: one live agent per key and account; a deleted one frees its key.
CREATE UNIQUE INDEX "agent_key_live" ON "agent"("account_id", "key") WHERE "deleted_at" IS NULL;

-- Hand-written: one of the nine avatar colours (AGENT_COLOR_COUNT, shared-types).
ALTER TABLE "agent" ADD CONSTRAINT "agent_color_chk" CHECK ("color" BETWEEN 0 AND 8);
