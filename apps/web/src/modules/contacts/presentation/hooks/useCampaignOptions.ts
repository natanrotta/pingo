import { useQuery } from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import type { CampaignOption } from "@/modules/contacts/domain/entities/Contact";
import { canHaveRecipients } from "@/modules/contacts/presentation/utils/campaignFilter";

/** The e-mail campaigns the contacts can be filtered by: the ones that can
 *  have recipients, the newest first. */
export function useCampaignOptions() {
  return useQuery({
    queryKey: queryKeys.contacts.campaignOptions(),
    queryFn: ({ signal }) => repositories.emailCampaigns.list(undefined, signal),
    select: (campaigns): CampaignOption[] =>
      campaigns.filter(canHaveRecipients).map(({ id, name }) => ({ id, name })),
  });
}
