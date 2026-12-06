import {
  ACCOUNT,
  IN_AN_HOUR,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { UnscheduleEmailCampaignUseCase } from "./unschedule-email-campaign.use-case";

describe("UnscheduleEmailCampaignUseCase", () => {
  it("turns a scheduled campaign back into a draft without its copy", async () => {
    const world = emailCampaignWorld();
    world.audience.add(1);
    const scheduled = await world.campaign({
      action: "schedule",
      scheduledAt: IN_AN_HOUR,
    });
    const sut = new UnscheduleEmailCampaignUseCase(world.campaigns);
    expect(await sut.execute(ACCOUNT, scheduled.id)).toMatchObject({
      status: "DRAFT",
      scheduledAt: null,
      subject: null,
      counts: { total: 1 },
    });
  });

  it("works only while scheduled (409)", async () => {
    const world = emailCampaignWorld();
    const draft = await world.campaign();
    const sut = new UnscheduleEmailCampaignUseCase(world.campaigns);
    await expect(sut.execute(ACCOUNT, draft.id)).rejects.toMatchObject({
      code: "EMAIL_CAMPAIGN_INVALID_STATE",
      details: { status: "DRAFT" },
    });
  });
});
