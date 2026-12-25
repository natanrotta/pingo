-- Two numbers of an event. `ordinal` is the order it was written in, given by
-- a sequence at once: two changes of a deal wait for each other, so it never
-- turns them around. `seq` is its position in the account, with no gap a
-- reader could mistake for a row not committed yet: it is empty when the event
-- is written, so no write of the CRM waits for another, and given after the
-- commit by the relay, one account at a time (`account_event_stream`).
--
-- On its own: the lock on the log ends here, before the rows are numbered.
-- Rows already there have no `ordinal` (the table is not rewritten).
CREATE SEQUENCE "account_event_ordinal_seq" AS BIGINT;
ALTER TABLE "account_event" ADD COLUMN "ordinal" BIGINT, ADD COLUMN "seq" INTEGER;
ALTER TABLE "account_event" ALTER COLUMN "ordinal" SET DEFAULT nextval('account_event_ordinal_seq'::regclass);
ALTER SEQUENCE "account_event_ordinal_seq" OWNED BY "account_event"."ordinal";

CREATE TABLE "account_event_stream" (
    "account_id" TEXT NOT NULL,
    "last_seq" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "account_event_stream_pkey" PRIMARY KEY ("account_id")
);
ALTER TABLE "account_event_stream" ADD CONSTRAINT "account_event_stream_account_id_fkey"
  FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
