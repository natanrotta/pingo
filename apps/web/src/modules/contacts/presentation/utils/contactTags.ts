import type { Tag } from "@/modules/contacts/domain/entities/Contact";

/** The longest label the API takes for a tag (`MAX_TAG_LABEL`). */
export const MAX_TAG_LABEL = 40;

/** How many tags a row of the list shows before "+N". */
export const TAGS_PER_ROW = 2;

/** The first tags of a contact and how many more it has. */
export function visibleTags(
  tags: readonly Tag[],
  max: number = TAGS_PER_ROW,
): { shown: Tag[]; hidden: number } {
  return {
    shown: tags.slice(0, max),
    hidden: Math.max(0, tags.length - max),
  };
}

/** Case and accents do not count in a search for a tag. */
const fold = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/** The tags whose label has what was typed. */
export function filterTags<T extends Tag>(
  tags: readonly T[],
  search: string,
): T[] {
  const query = fold(search);
  return query ? tags.filter(({ label }) => fold(label).includes(query)) : [...tags];
}

/** Whether a tag already has this label, case aside: the API refuses a
 *  second one (`TAG_LABEL_TAKEN`). */
export function hasTagLabel(tags: readonly Tag[], label: string): boolean {
  const query = label.trim().toLowerCase();
  return tags.some((tag) => tag.label.toLowerCase() === query);
}

/** The same set of tag ids, whatever the order. */
export function sameTagIds(
  a: readonly string[],
  b: readonly string[],
): boolean {
  const set = new Set(a);
  return set.size === new Set(b).size && b.every((id) => set.has(id));
}
