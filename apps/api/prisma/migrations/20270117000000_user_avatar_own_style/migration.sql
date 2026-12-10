-- A user no longer shows one of the contacts' illustrations: it has avatars of its own
-- (`USER_AVATAR_REFS` of shared-types, `user-01` to `user-30`, drawn by the web). Every
-- row gets a new one at random, deleted rows included; `updated_at` is untouched.
-- Rollback: put back the default and the CHECK of 20270116000000_user_avatar_ref and
-- draw an 'avatar-NN' for every row (the previous pick is not kept).
ALTER TABLE "user" DROP CONSTRAINT "user_avatar_ref_chk";

ALTER TABLE "user" ALTER COLUMN "avatar_ref" SET DEFAULT ('user-' || lpad((floor(random() * 30) + 1)::int::text, 2, '0'));

UPDATE "user" SET "avatar_ref" = 'user-' || lpad((floor(random() * 30) + 1)::int::text, 2, '0');

-- Hand-written: only a ref of `USER_AVATAR_REFS` (shared-types).
ALTER TABLE "user" ADD CONSTRAINT "user_avatar_ref_chk"
  CHECK ("avatar_ref" ~ '^user-(0[1-9]|[12][0-9]|30)$');
