-- The account's user has no photo of its own any more: what it shows is only the pointer
-- "avatar_ref" (an image file of the web app). The column held the URL of an uploaded
-- photo, or of the Google picture; nothing reads it now. `updated_at` is untouched.
-- Rollback: ALTER TABLE "user" ADD COLUMN "avatar_url" TEXT (nullable; the photos are not
-- kept, so every row comes back NULL).
ALTER TABLE "user" DROP COLUMN "avatar_url";
