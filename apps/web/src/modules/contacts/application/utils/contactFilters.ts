import {
  CONTACT_EMAIL_FILTERS,
  TAG_MATCHES,
  type ContactEmailFilter,
  type TagMatch,
} from "@pingo/shared-types";
import type {
  ContactCampaignFilter,
  ContactFilter,
  ContactListQuery,
} from "@/modules/contacts/domain/entities/Contact";
import { dayRangeOf, parseDay } from "@/shared/utils/dayRange";

/** The search params of the list: `?tag=…&tag=…&match=all&email=with&from=…&to=…&camp=…&nocamp=…`.
 *  Never the search: it is what somebody typed (a phone, an e-mail), so it
 *  stays out of the URL. */
export const CONTACT_PARAMS = {
  tag: "tag",
  match: "match",
  email: "email",
  from: "from",
  to: "to",
  /** A campaign the contact was in, and one it was not in. */
  participated: "camp",
  notParticipated: "nocamp",
} as const;

/** What the URL asks for, with what is not valid left out. */
export interface ContactUrlFilter {
  tagIds: string[];
  tagMatch: TagMatch;
  email: ContactEmailFilter;
  /** `YYYY-MM-DD`, or null when that end is open. */
  fromDay: string | null;
  toDay: string | null;
  campaigns: ContactCampaignFilter;
}

const isTagMatch = (value: string | null): value is TagMatch =>
  (TAG_MATCHES as readonly (string | null)[]).includes(value);

const isEmailFilter = (value: string | null): value is ContactEmailFilter =>
  (CONTACT_EMAIL_FILTERS as readonly (string | null)[]).includes(value);

const idsOf = (params: URLSearchParams, key: string) =>
  [...new Set(params.getAll(key).filter(Boolean))].sort();

/** The filter of the URL. The tags and the campaigns are unique and sorted,
 *  so the same choice is the same list; a campaign on both sides counts as
 *  "participou". */
export function readContactFilter(params: URLSearchParams): ContactUrlFilter {
  const match = params.get(CONTACT_PARAMS.match);
  const email = params.get(CONTACT_PARAMS.email);
  const participated = idsOf(params, CONTACT_PARAMS.participated);
  return {
    tagIds: idsOf(params, CONTACT_PARAMS.tag),
    tagMatch: isTagMatch(match) ? match : "any",
    email: isEmailFilter(email) ? email : "any",
    fromDay: parseDay(params.get(CONTACT_PARAMS.from)),
    toDay: parseDay(params.get(CONTACT_PARAMS.to)),
    campaigns: {
      participated,
      notParticipated: idsOf(params, CONTACT_PARAMS.notParticipated).filter(
        (id) => !participated.includes(id),
      ),
    },
  };
}

/** The filter the list asks for: the days taken whole, in the browser's own
 *  time zone. */
export function contactFilterOf(
  url: ContactUrlFilter,
  search: string,
): ContactFilter {
  const range = dayRangeOf(url.fromDay, url.toDay);
  return {
    search: search.trim(),
    tagIds: url.tagIds,
    tagMatch: url.tagMatch,
    email: url.email,
    createdFrom: range.from,
    createdTo: range.to,
    campaigns: url.campaigns,
  };
}

/** The campaigns part of `POST /contacts/list`: only the lists with ids. */
export function toCampaignQuery(
  campaigns: ContactCampaignFilter,
): ContactListQuery["campaigns"] | undefined {
  const { participated, notParticipated } = campaigns;
  if (participated.length === 0 && notParticipated.length === 0)
    return undefined;
  return {
    ...(participated.length > 0 ? { participated: [...participated] } : {}),
    ...(notParticipated.length > 0
      ? { notParticipated: [...notParticipated] }
      : {}),
  };
}

/** The body of `POST /contacts/list`: only what filters. */
export function toListQuery(
  filter: ContactFilter,
  cursor: string | null,
): ContactListQuery {
  const campaigns = toCampaignQuery(filter.campaigns);
  return {
    ...(filter.search ? { search: filter.search } : {}),
    ...(filter.tagIds.length > 0
      ? { tagIds: [...filter.tagIds], tagMatch: filter.tagMatch }
      : {}),
    ...(filter.email !== "any" ? { email: filter.email } : {}),
    ...(filter.createdFrom ? { createdFrom: filter.createdFrom } : {}),
    ...(filter.createdTo ? { createdTo: filter.createdTo } : {}),
    ...(campaigns ? { campaigns } : {}),
    ...(cursor ? { cursor } : {}),
  };
}

/** Anything narrower than every contact. */
export function isFiltered(filter: ContactFilter): boolean {
  return (
    filter.search !== "" ||
    filter.tagIds.length > 0 ||
    filter.email !== "any" ||
    filter.createdFrom !== null ||
    filter.createdTo !== null ||
    filter.campaigns.participated.length > 0 ||
    filter.campaigns.notParticipated.length > 0
  );
}
