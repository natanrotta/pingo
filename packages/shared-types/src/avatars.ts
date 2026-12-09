/**
 * The illustrations a contact shows when it has no photo. Each one is
 * `apps/web/src/assets/avatars/<ref>.svg`, and the database default of
 * `contact.avatar_ref` draws one of this same range (its CHECK
 * `contact_avatar_ref_chk` refuses any other).
 */
export const AVATAR_REFS = [
  "avatar-01",
  "avatar-02",
  "avatar-03",
  "avatar-04",
  "avatar-05",
  "avatar-06",
  "avatar-07",
  "avatar-08",
  "avatar-09",
  "avatar-10",
  "avatar-11",
  "avatar-12",
  "avatar-13",
  "avatar-14",
  "avatar-15",
  "avatar-16",
  "avatar-17",
  "avatar-18",
  "avatar-19",
  "avatar-20",
  "avatar-21",
  "avatar-22",
  "avatar-23",
  "avatar-24",
  "avatar-25",
  "avatar-26",
  "avatar-27",
  "avatar-28",
  "avatar-29",
  "avatar-30",
  "avatar-31",
  "avatar-32",
] as const;

export type AvatarRef = (typeof AVATAR_REFS)[number];

/** How many avatars a user picks from. */
export const USER_AVATAR_COUNT = 45;

/**
 * The avatars of the account's user: `user-01` to `user-45`. Each one is
 * `apps/web/src/assets/user-avatars/<ref>.webp`: a face of its own style, so
 * a person never looks like a contact (the illustrations above) or an AI
 * agent (eyes on a colour). A user has no photo: this ref is its whole
 * picture. The database default of `user.avatar_ref` draws one of this same
 * range (its CHECK `user_avatar_ref_chk` refuses any other).
 */
export type UserAvatarRef = `user-${string}`;

export const USER_AVATAR_REFS: readonly UserAvatarRef[] = Array.from(
  { length: USER_AVATAR_COUNT },
  (_, index): UserAvatarRef => `user-${String(index + 1).padStart(2, "0")}`,
);

export function isUserAvatarRef(value: unknown): value is UserAvatarRef {
  return (USER_AVATAR_REFS as readonly unknown[]).includes(value);
}
