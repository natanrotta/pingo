-- E-mail marketing, stage 2 (review): the contact-level opt-out of the
-- account's e-mail campaigns, and the `email-sends` loop's per-account state
-- (a lease instead of a lock held across network calls, a back-off after an
-- outage, and the rotation of the accounts). Nullable columns only: going back
-- is dropping them.

-- AlterTable
ALTER TABLE "contact" ADD COLUMN     "email_unsubscribed_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "millionsend_connector_auth" ADD COLUMN     "last_served_at" TIMESTAMP(3),
ADD COLUMN     "send_lease_id" TEXT,
ADD COLUMN     "send_lease_until" TIMESTAMP(3),
ADD COLUMN     "send_retry_at" TIMESTAMP(3);
