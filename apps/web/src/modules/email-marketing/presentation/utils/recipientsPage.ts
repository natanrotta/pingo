/** Where a page of `size` rows sits: "1–10 de 22" and "1 / 3". `loaded` rows
 *  are on hand, `total` is what there is (the API's count, or `loaded` when a
 *  filter leaves it unknown); more may come while `hasMore`. */
export function pageOf(
  loaded: number,
  total: number,
  page: number,
  size: number,
  hasMore: boolean,
): { from: number; to: number; totalLabel: string; pages: number | null; hasNext: boolean } {
  const known = Math.max(total, loaded);
  const isKnown = total >= loaded && (!hasMore || total > loaded);
  const from = loaded === 0 ? 0 : page * size + 1;
  const to = Math.min((page + 1) * size, loaded);
  return {
    from,
    to,
    totalLabel: isKnown ? String(known) : `${loaded}+`,
    pages: isKnown ? Math.max(1, Math.ceil(known / size)) : null,
    hasNext: (page + 1) * size < loaded || hasMore,
  };
}
