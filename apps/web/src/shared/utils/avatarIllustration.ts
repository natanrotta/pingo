import { AVATAR_REFS, type AvatarRef } from "@pingo/shared-types";

const FILES = import.meta.glob<string>("../../assets/avatars/*.svg", {
  query: "?url",
  import: "default",
  eager: true,
});

const URL_BY_REF = new Map(
  Object.entries(FILES).map(([path, url]) => [
    path.slice(path.lastIndexOf("/") + 1, -".svg".length),
    url,
  ]),
);

/** The file of an illustration; `null` for none or an unknown ref. */
export function avatarIllustrationUrl(
  ref: string | null | undefined,
): string | null {
  return (ref && URL_BY_REF.get(ref)) || null;
}

/** The size of the stack that stands for a group without a photo. */
const GROUP_SIZE = 3;

/**
 * Three different illustrations for a group, always the same ones for the
 * same seed (its id): a group has no contact to keep a choice, and a stack
 * that changed on every render would look like a different group.
 */
export function groupAvatarRefs(seed: string): AvatarRef[] {
  // FNV-1a: small, and spreads close ids apart.
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  const count = AVATAR_REFS.length;
  const first = hash % count;
  // A step coprime with 32 and never 0: the three are different.
  const step = 1 + 2 * ((hash >>> 8) % (count / 2 - 1));
  return Array.from(
    { length: GROUP_SIZE },
    (_, index) => AVATAR_REFS[(first + index * step) % count],
  );
}
