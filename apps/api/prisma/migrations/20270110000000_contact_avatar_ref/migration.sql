-- The illustration a contact shows without a photo (files in apps/web/src/assets/avatars).
-- The default is volatile, so Postgres draws one value per existing row while it adds the
-- column: this is also the backfill, deleted rows included. `updated_at` is untouched.
-- Rollback: ALTER TABLE "contact" DROP COLUMN "avatar_ref" (the photo stays in "avatar_key").
ALTER TABLE "contact" ADD COLUMN "avatar_ref" TEXT NOT NULL DEFAULT ('avatar-' || lpad((floor(random() * 32) + 1)::int::text, 2, '0'));

-- Hand-written: only a ref of `AVATAR_REFS` (shared-types).
ALTER TABLE "contact" ADD CONSTRAINT "contact_avatar_ref_chk"
  CHECK ("avatar_ref" ~ '^avatar-(0[1-9]|[12][0-9]|3[0-2])$');
