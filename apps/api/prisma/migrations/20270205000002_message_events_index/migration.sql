-- What the daily task deletes (`purgeMessages`), the oldest first. Only the
-- messages of this deploy are of these types when it is built.
CREATE INDEX "account_event_message_idx" ON "account_event"("created_at")
  WHERE "type" LIKE 'chat.message%';
