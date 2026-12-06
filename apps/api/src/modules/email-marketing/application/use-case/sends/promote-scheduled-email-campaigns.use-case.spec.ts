import {
  ACCOUNT,
  IN_AN_HOUR,
  NOW,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { mockLoggerProvider } from "@test/mocks/providers.mock";
import { PromoteScheduledEmailCampaignsUseCase } from "./promote-scheduled-email-campaigns.use-case";

describe("PromoteScheduledEmailCampaignsUseCase", () => {
  it("starts a scheduled campaign at its time, not before (AC-4)", async () => {
    const world = emailCampaignWorld();
    world.audience.add(1);
    const scheduled = await world.campaign({
      action: "schedule",
      scheduledAt: IN_AN_HOUR,
    });
    const sut = new PromoteScheduledEmailCampaignsUseCase(
      world.campaigns,
      mockLoggerProvider(),
    );

    expect(await sut.execute(NOW)).toBe(0);
    expect(world.campaigns.campaigns.get(scheduled.id)?.status).toBe(
      "SCHEDULED",
    );
    expect(await sut.execute(IN_AN_HOUR)).toBe(1);
    expect(world.campaigns.campaigns.get(scheduled.id)).toMatchObject({
      status: "SENDING",
      startedAt: IN_AN_HOUR,
      accountId: ACCOUNT,
    });
    expect(await sut.execute(IN_AN_HOUR)).toBe(0);
  });
});
