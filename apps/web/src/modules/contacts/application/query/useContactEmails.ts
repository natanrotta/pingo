import { useQuery } from "@tanstack/react-query";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";

/** The campaign e-mails a contact was sent, for its modal's tab. Read again
 *  each time the tab opens: it may have opened one since. */
export function useContactEmails(contactId: string) {
  return useQuery({
    queryKey: queryKeys.contacts.emails(contactId),
    queryFn: ({ signal }) =>
      repositories.emailCampaigns.listByContact(contactId, signal),
    staleTime: 0,
  });
}
