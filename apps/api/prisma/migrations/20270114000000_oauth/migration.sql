-- OAuth for the MCP connections: Pingo as the authorization server. The clients that ask
-- (registered, or known by their metadata URL), the authorization codes, the grants a user
-- gave (one agent each; the credential listed in "API e MCP") and their hashed tokens.
-- Additive: four new tables and two types; nothing that runs today reads them, and the
-- `pgo_` tokens are untouched.
-- Rollback: drop table "oauth_token", "oauth_code", "oauth_grant", "oauth_client" (in this
-- order); drop type "oauth_token_kind", "oauth_client_kind". Every authorization is lost
-- with them: the connected platforms ask the user to consent again.

-- CreateEnum
CREATE TYPE "oauth_client_kind" AS ENUM ('REGISTERED', 'METADATA_DOCUMENT');

-- CreateEnum
CREATE TYPE "oauth_token_kind" AS ENUM ('ACCESS', 'REFRESH');

-- CreateTable
CREATE TABLE "oauth_client" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "client_id" TEXT NOT NULL,
    "kind" "oauth_client_kind" NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "redirect_uris" TEXT[],
    "client_uri" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_client_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oauth_code" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "code_hash" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "redirect_uri" TEXT NOT NULL,
    "code_challenge" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "consumed_at" TIMESTAMP(3),
    "grant_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_code_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oauth_grant" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "last_used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_grant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oauth_token" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "grant_id" TEXT NOT NULL,
    "kind" "oauth_token_kind" NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "consumed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_token_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "oauth_client_client_id_key" ON "oauth_client"("client_id");

-- CreateIndex
CREATE INDEX "oauth_client_created_at_idx" ON "oauth_client"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_code_code_hash_key" ON "oauth_code"("code_hash");

-- CreateIndex
CREATE INDEX "oauth_code_expires_at_idx" ON "oauth_code"("expires_at");

-- CreateIndex
CREATE INDEX "oauth_grant_account_id_created_at_idx" ON "oauth_grant"("account_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "oauth_grant_client_id_idx" ON "oauth_grant"("client_id");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_token_token_hash_key" ON "oauth_token"("token_hash");

-- CreateIndex
CREATE INDEX "oauth_token_grant_id_idx" ON "oauth_token"("grant_id");

-- AddForeignKey
ALTER TABLE "oauth_code" ADD CONSTRAINT "oauth_code_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "oauth_client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_code" ADD CONSTRAINT "oauth_code_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_grant" ADD CONSTRAINT "oauth_grant_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_grant" ADD CONSTRAINT "oauth_grant_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_grant" ADD CONSTRAINT "oauth_grant_agent_id_account_id_fkey" FOREIGN KEY ("agent_id", "account_id") REFERENCES "agent"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_grant" ADD CONSTRAINT "oauth_grant_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "oauth_client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_token" ADD CONSTRAINT "oauth_token_grant_id_fkey" FOREIGN KEY ("grant_id") REFERENCES "oauth_grant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: a client with nowhere to send the user back could never finish a flow.
ALTER TABLE "oauth_client" ADD CONSTRAINT "oauth_client_redirects_chk" CHECK (cardinality("redirect_uris") > 0);

-- Hand-written: only a refresh token is used up; an access token just expires.
ALTER TABLE "oauth_token" ADD CONSTRAINT "oauth_token_consumed_chk" CHECK ("consumed_at" IS NULL OR "kind" = 'REFRESH');
