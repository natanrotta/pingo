-- What a member or an agent wrote about a deal.
CREATE TABLE "deal_note" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "account_id" TEXT NOT NULL,
    "deal_id" TEXT NOT NULL,
    "author_user_id" TEXT,
    "author_agent_id" TEXT,
    "text" VARCHAR(2000) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deal_note_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "deal_note_author_chk" CHECK (num_nonnulls("author_user_id", "author_agent_id") <= 1),
    CONSTRAINT "deal_note_text_chk" CHECK (length(btrim("text")) > 0)
);

CREATE INDEX "deal_note_deal_id_created_at_id_idx" ON "deal_note"("deal_id", "created_at" DESC, "id");
CREATE INDEX "deal_note_account_id_author_agent_id_idx" ON "deal_note"("account_id", "author_agent_id");
CREATE INDEX "deal_note_author_user_id_idx" ON "deal_note"("author_user_id");

ALTER TABLE "deal_note" ADD CONSTRAINT "deal_note_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "deal_note" ADD CONSTRAINT "deal_note_deal_id_account_id_fkey" FOREIGN KEY ("deal_id", "account_id") REFERENCES "deal"("id", "account_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "deal_note" ADD CONSTRAINT "deal_note_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "deal_note" ADD CONSTRAINT "deal_note_author_agent_id_account_id_fkey" FOREIGN KEY ("author_agent_id", "account_id") REFERENCES "agent"("id", "account_id") ON DELETE NO ACTION ON UPDATE CASCADE;
