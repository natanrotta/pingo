import { isUserAvatarRef } from "@pingo/shared-types";

const FILES = import.meta.glob<string>("../../assets/user-avatars/*.webp", {
  query: "?url",
  import: "default",
  eager: true,
});

const URL_BY_REF = new Map(
  Object.entries(FILES).map(([path, url]) => [
    path.slice(path.lastIndexOf("/") + 1, -".webp".length),
    url,
  ]),
);

/**
 * The file of a user's avatar (160 px, a few KB: only its URL is in the
 * bundle, and the browser fetches the ones on screen). `null` for none, for a
 * ref out of `USER_AVATAR_REFS`, and so for a contact's illustration.
 */
export function userAvatarUrl(ref: string | null | undefined): string | null {
  return (isUserAvatarRef(ref) && URL_BY_REF.get(ref)) || null;
}
