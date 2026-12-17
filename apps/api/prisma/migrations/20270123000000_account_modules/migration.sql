-- CreateEnum
CREATE TYPE "membership_role" AS ENUM ('ADMIN', 'USER');

-- CreateEnum
CREATE TYPE "invite_status" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');

-- AlterTable
ALTER TABLE "account" ADD COLUMN     "feature_version" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "account_membership" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" "membership_role" NOT NULL DEFAULT 'USER',
    "is_owner" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "account_membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_invite" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "membership_role" NOT NULL DEFAULT 'USER',
    "token_hash" TEXT NOT NULL,
    "invited_by" TEXT NOT NULL,
    "status" "invite_status" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "account_invite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feature" (
    "key" TEXT NOT NULL,

    CONSTRAINT "feature_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "account_feature" (
    "account_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,

    CONSTRAINT "account_feature_pkey" PRIMARY KEY ("account_id","key")
);

-- CreateTable
CREATE TABLE "account_membership_feature" (
    "account_id" TEXT NOT NULL,
    "membership_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,

    CONSTRAINT "account_membership_feature_pkey" PRIMARY KEY ("account_id","membership_id","key")
);

-- CreateTable
CREATE TABLE "account_invite_feature" (
    "account_id" TEXT NOT NULL,
    "invite_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,

    CONSTRAINT "account_invite_feature_pkey" PRIMARY KEY ("account_id","invite_id","key")
);

-- CreateTable
CREATE TABLE "login_challenge" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_version" INTEGER NOT NULL,
    "code_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sends" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "consumed_at" TIMESTAMP(3),

    CONSTRAINT "login_challenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_session" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "account_id" TEXT,
    "token_version" INTEGER NOT NULL,
    "refresh_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_session_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "account_membership_user_id_idx" ON "account_membership"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "account_membership_account_id_user_id_key" ON "account_membership"("account_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "account_membership_account_id_id_key" ON "account_membership"("account_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "account_invite_token_hash_key" ON "account_invite"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "account_invite_account_id_id_key" ON "account_invite"("account_id", "id");

-- CreateIndex
CREATE INDEX "account_membership_feature_account_id_key_idx" ON "account_membership_feature"("account_id", "key");

-- CreateIndex
CREATE INDEX "account_invite_feature_account_id_key_idx" ON "account_invite_feature"("account_id", "key");

-- CreateIndex
CREATE INDEX "login_challenge_user_id_created_at_idx" ON "login_challenge"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "login_challenge_expires_at_idx" ON "login_challenge"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "auth_session_refresh_hash_key" ON "auth_session"("refresh_hash");

-- CreateIndex
CREATE INDEX "auth_session_user_id_account_id_idx" ON "auth_session"("user_id", "account_id");

-- CreateIndex
CREATE INDEX "auth_session_expires_at_idx" ON "auth_session"("expires_at");

-- AddForeignKey
ALTER TABLE "account_membership" ADD CONSTRAINT "account_membership_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_membership" ADD CONSTRAINT "account_membership_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_invite" ADD CONSTRAINT "account_invite_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_feature" ADD CONSTRAINT "account_feature_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_feature" ADD CONSTRAINT "account_feature_key_fkey" FOREIGN KEY ("key") REFERENCES "feature"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_membership_feature" ADD CONSTRAINT "account_membership_feature_account_id_membership_id_fkey" FOREIGN KEY ("account_id", "membership_id") REFERENCES "account_membership"("account_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_membership_feature" ADD CONSTRAINT "account_membership_feature_account_id_key_fkey" FOREIGN KEY ("account_id", "key") REFERENCES "account_feature"("account_id", "key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_invite_feature" ADD CONSTRAINT "account_invite_feature_account_id_invite_id_fkey" FOREIGN KEY ("account_id", "invite_id") REFERENCES "account_invite"("account_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_invite_feature" ADD CONSTRAINT "account_invite_feature_account_id_key_fkey" FOREIGN KEY ("account_id", "key") REFERENCES "account_feature"("account_id", "key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "login_challenge" ADD CONSTRAINT "login_challenge_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_session" ADD CONSTRAINT "auth_session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;


CREATE UNIQUE INDEX one_active_owner ON account_membership(account_id) WHERE is_owner AND deleted_at IS NULL;
ALTER TABLE account_membership ADD CONSTRAINT owner_is_admin CHECK (NOT is_owner OR role = 'ADMIN');
CREATE UNIQUE INDEX pending_invitation ON account_invite(account_id, lower(email)) WHERE status = 'PENDING';

INSERT INTO feature(key) VALUES
('DEVICES'),
('WHATSAPP_QR'),
('WHATSAPP_OFFICIAL'),
('TEMPLATES'),
('INSTAGRAM'),
('INSTAGRAM_INTERACTIONS'),
('INBOX'),
('SCHEDULED_MESSAGES'),
('CONTACTS'),
('CONTACT_IMPORTS'),
('TAGS'),
('PIPELINE'),
('PIPELINE_WEBHOOKS'),
('EMAIL_MARKETING'),
('AI_ACTIONS'),
('PUBLIC_API'),
('MCP'),
('DEVICE_WEBHOOKS');

-- Only new accounts receive the launch set. Future keys require explicit opt-in.
CREATE FUNCTION initialize_account_features() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO account_feature(account_id, key)
  SELECT NEW.id, key FROM feature WHERE key IN ('DEVICES', 'WHATSAPP_QR', 'WHATSAPP_OFFICIAL', 'TEMPLATES', 'INSTAGRAM', 'INSTAGRAM_INTERACTIONS', 'INBOX', 'SCHEDULED_MESSAGES', 'CONTACTS', 'CONTACT_IMPORTS', 'TAGS', 'PIPELINE', 'PIPELINE_WEBHOOKS', 'EMAIL_MARKETING', 'AI_ACTIONS', 'PUBLIC_API', 'MCP', 'DEVICE_WEBHOOKS');
  RETURN NEW;
END;
$$;
CREATE TRIGGER initialize_account_features AFTER INSERT ON account
FOR EACH ROW EXECUTE FUNCTION initialize_account_features();
