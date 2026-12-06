/**
 * The statuses of a campaign and of each of its recipients. Declared once in
 * `@pingo/shared-types` and mirrored by the Prisma enums
 * `email_campaign_status` and `email_recipient_status`:
 * `email-campaign-status.spec.ts` pins them.
 */
export type {
  EmailAbLabel,
  EmailCampaignPauseReason,
  EmailCampaignStatus,
  EmailRecipientStatus,
  EmailSkipReason,
} from "@pingo/shared-types";
