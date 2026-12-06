import {
  EMAIL_CAMPAIGN_STATUSES,
  EMAIL_RECIPIENT_STATUSES,
  type EmailCampaignStatus,
  type EmailRecipientStatus,
} from "@pingo/shared-types";
import {
  email_campaign_status,
  email_recipient_status,
} from "@generated/prisma/enums";

describe("E-mail campaign statuses wire contract", () => {
  it("matches the Prisma email_campaign_status enum", () => {
    expect([...EMAIL_CAMPAIGN_STATUSES].sort()).toEqual(
      Object.values(email_campaign_status).sort(),
    );
    expectTypeOf<EmailCampaignStatus>().toEqualTypeOf<email_campaign_status>();
  });

  it("matches the Prisma email_recipient_status enum", () => {
    expect([...EMAIL_RECIPIENT_STATUSES].sort()).toEqual(
      Object.values(email_recipient_status).sort(),
    );
    expectTypeOf<EmailRecipientStatus>().toEqualTypeOf<email_recipient_status>();
  });
});
