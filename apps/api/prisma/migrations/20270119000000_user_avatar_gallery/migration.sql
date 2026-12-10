-- The user's avatars are now 45 pictures (`USER_AVATAR_REFS` of shared-types, the files
-- of apps/web/src/assets/user-avatars): `user-01` to `user-45`. A row keeps its number,
-- which is in the new range; only the default and the CHECK widen.
-- Rollback: put back the default and the CHECK of 20270117000000_user_avatar_own_style,
-- after drawing a ref up to 30 for the rows above it.
ALTER TABLE "user" DROP CONSTRAINT "user_avatar_ref_chk";

ALTER TABLE "user" ALTER COLUMN "avatar_ref" SET DEFAULT ('user-' || lpad((floor(random() * 45) + 1)::int::text, 2, '0'));

-- Hand-written: only a ref of `USER_AVATAR_REFS` (shared-types).
ALTER TABLE "user" ADD CONSTRAINT "user_avatar_ref_chk"
  CHECK ("avatar_ref" ~ '^user-(0[1-9]|[1-3][0-9]|4[0-5])$');
