import type { ContactCampaignFilter } from "@/modules/contacts/domain/entities/Contact";

type Side = keyof ContactCampaignFilter;

/** Moves a campaign to `side`, or out of the filter when it is already
 *  there: a campaign is on one side at most. */
export function toggleCampaign(
  value: ContactCampaignFilter,
  side: Side,
  id: string,
): ContactCampaignFilter {
  const without = {
    participated: value.participated.filter((item) => item !== id),
    notParticipated: value.notParticipated.filter((item) => item !== id),
  };
  return value[side].includes(id)
    ? without
    : { ...without, [side]: [...without[side], id] };
}

/** Whether a campaign can have recipients, so a contact can have taken part
 *  in it: it started sending (a draft, a scheduled one or one canceled before
 *  it started has none). One rule for every list of campaigns to filter by. */
export const canHaveRecipients = (campaign: {
  status: string;
  startedAt: string | null;
}) =>
  campaign.startedAt !== null ||
  campaign.status === "SENDING" ||
  campaign.status === "PAUSED" ||
  campaign.status === "COMPLETED";

/** The filter by campaign without the ones that are gone (a link to a
 *  deleted campaign, an id typed by hand). */
export function knownCampaignsOf(
  value: ContactCampaignFilter,
  known: ReadonlySet<string>,
): ContactCampaignFilter {
  return {
    participated: value.participated.filter((id) => known.has(id)),
    notParticipated: value.notParticipated.filter((id) => known.has(id)),
  };
}
