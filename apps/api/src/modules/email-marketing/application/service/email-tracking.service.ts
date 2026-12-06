import type { EmailTrackingDTO } from "@pingo/shared-types";
import type { ProviderDomainTracking } from "@modules/email-marketing/domain/provider/email-campaign-provider.interface";

/** MillionSend says a record that resolves as `verified`. */
const VERIFIED = "verified";

/** Tracking records opens and clicks only once both are on and the tracking
 *  host resolves to MillionSend. */
export const trackingDTO = (
  tracking: ProviderDomainTracking,
): EmailTrackingDTO => ({
  domain: tracking.name,
  openTracking: tracking.openTracking,
  clickTracking: tracking.clickTracking,
  subdomain: tracking.subdomain,
  record: tracking.trackingRecord,
  active:
    tracking.openTracking &&
    tracking.clickTracking &&
    tracking.trackingRecord?.status === VERIFIED,
});
