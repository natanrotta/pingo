import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type {
  ContactCampaignFilter,
  ContactEmailFilter,
  TagMatch,
} from "@/modules/contacts/domain/entities/Contact";
import {
  CONTACT_PARAMS,
  contactFilterOf,
  isFiltered,
  readContactFilter,
} from "@/modules/contacts/presentation/utils/contactFilters";
import { knownCampaignsOf } from "@/modules/contacts/presentation/utils/campaignFilter";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { parseDay } from "@/shared/utils/dayRange";

const SEARCH_DEBOUNCE_MS = 300;

/**
 * What the list of contacts shows. The tags, how they match, the e-mail, the
 * days of creation and the e-mail campaigns sit in the URL, so a reload or a shared link keeps
 * them; the search does not (`CONTACT_PARAMS`).
 *
 * @param knownTagIds the tags of the account, once known: a tag in the URL
 *   that is gone does not filter. Until then the list waits (`isReady`) when
 *   the URL names a tag.
 * @param knownCampaignIds the same for the e-mail campaigns of the URL.
 */
export function useContactFilters(
  knownTagIds: ReadonlySet<string> | null,
  knownCampaignIds: ReadonlySet<string> | null = null,
) {
  const [params, setParams] = useSearchParams();
  const read = useMemo(() => readContactFilter(params), [params]);
  const url = useMemo(
    () => ({
      ...read,
      tagIds: knownTagIds
        ? read.tagIds.filter((id) => knownTagIds.has(id))
        : read.tagIds,
      campaigns: knownCampaignIds
        ? knownCampaignsOf(read.campaigns, knownCampaignIds)
        : read.campaigns,
    }),
    [read, knownTagIds, knownCampaignIds],
  );
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, SEARCH_DEBOUNCE_MS);

  const update = useCallback(
    (change: (next: URLSearchParams) => void) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          change(next);
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  // From the URL as it is when the change applies: two quick toggles both
  // count.
  const toggleTag = useCallback(
    (tagId: string) =>
      update((next) => {
        const ids = next.getAll(CONTACT_PARAMS.tag);
        next.delete(CONTACT_PARAMS.tag);
        const kept = ids.filter((id) => id !== tagId);
        for (const id of kept.length < ids.length ? kept : [...ids, tagId]) {
          next.append(CONTACT_PARAMS.tag, id);
        }
      }),
    [update],
  );
  const setTagMatch = useCallback(
    (value: TagMatch) =>
      update((next) =>
        value === "any"
          ? next.delete(CONTACT_PARAMS.match)
          : next.set(CONTACT_PARAMS.match, value),
      ),
    [update],
  );
  const clearTags = useCallback(
    () =>
      update((next) => {
        next.delete(CONTACT_PARAMS.tag);
        next.delete(CONTACT_PARAMS.match);
      }),
    [update],
  );
  const setEmail = useCallback(
    (value: ContactEmailFilter) =>
      update((next) =>
        value === "any"
          ? next.delete(CONTACT_PARAMS.email)
          : next.set(CONTACT_PARAMS.email, value),
      ),
    [update],
  );
  /** The days of creation (`YYYY-MM-DD`); an empty one is open. */
  const setDays = useCallback(
    (from: string, to: string) =>
      update((next) => {
        for (const [key, day] of [
          [CONTACT_PARAMS.from, parseDay(from)],
          [CONTACT_PARAMS.to, parseDay(to)],
        ] as const) {
          if (day) next.set(key, day);
          else next.delete(key);
        }
      }),
    [update],
  );
  const clearDays = useCallback(() => setDays("", ""), [setDays]);
  /** The campaigns the contacts were in, and the ones they were not in. */
  const setCampaigns = useCallback(
    (value: ContactCampaignFilter) =>
      update((next) => {
        next.delete(CONTACT_PARAMS.participated);
        next.delete(CONTACT_PARAMS.notParticipated);
        for (const id of value.participated) {
          next.append(CONTACT_PARAMS.participated, id);
        }
        for (const id of value.notParticipated) {
          next.append(CONTACT_PARAMS.notParticipated, id);
        }
      }),
    [update],
  );
  const clear = useCallback(() => {
    setSearch("");
    update((next) => {
      for (const key of Object.values(CONTACT_PARAMS)) next.delete(key);
    });
  }, [update]);

  const filter = useMemo(
    () => contactFilterOf(url, debouncedSearch),
    [url, debouncedSearch],
  );

  return {
    filter,
    search,
    setSearch,
    tagIds: url.tagIds,
    tagMatch: url.tagMatch,
    toggleTag,
    setTagMatch,
    clearTags,
    email: url.email,
    setEmail,
    days: { from: url.fromDay, to: url.toDay },
    campaigns: url.campaigns,
    setCampaigns,
    setDays,
    clearDays,
    clear,
    isFiltered: isFiltered(filter),
    isReady:
      (knownTagIds !== null || read.tagIds.length === 0) &&
      (knownCampaignIds !== null ||
        (read.campaigns.participated.length === 0 &&
          read.campaigns.notParticipated.length === 0)),
  };
}
