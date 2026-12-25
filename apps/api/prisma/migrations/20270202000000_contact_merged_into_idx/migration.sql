-- The records merged into a contact, whose history is its history too. On its
-- own, so that it holds the writers of `contact` while nothing else is held.
CREATE INDEX "contact_merged_into_idx" ON "contact"("merged_into_id")
  WHERE "merged_into_id" IS NOT NULL;
