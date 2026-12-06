import type { ProviderDomain } from "../provider/email-campaign-provider.interface";

/** The domain part of an e-mail, in lower case. */
export const domainOf = (email: string): string =>
  email.slice(email.lastIndexOf("@") + 1).toLowerCase();

/** The key's domain that sends campaigns as `fromEmail` (the same name, not a
 *  parent domain), or `null`. */
export function sendingDomainFor(
  fromEmail: string,
  domains: ProviderDomain[],
): ProviderDomain | null {
  const wanted = domainOf(fromEmail);
  return (
    domains.find(
      (domain) =>
        domain.canSendCampaigns && domain.name.toLowerCase() === wanted,
    ) ?? null
  );
}
