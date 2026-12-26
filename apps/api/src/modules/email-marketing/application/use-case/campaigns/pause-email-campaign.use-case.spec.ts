import { userOrigin } from "@modules/activity/domain/value-object/actor";
import {
  ACCOUNT,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { PauseEmailCampaignUseCase } from "./pause-email-campaign.use-case";

const ORIGIN = userOrigin("u");

describe("PauseEmailCampaignUseCase", () => {
  it("pauses a sending campaign, by the user", async () => {
    const world = emailCampaignWorld();
    world.audience.add(1);
    const sending = await world.campaign({ action: "start" });
    const sut = new PauseEmailCampaignUseCase(world.campaigns);
    expect(await sut.execute(ACCOUNT, sending.id, ORIGIN)).toMatchObject({
      status: "PAUSED",
      pausedReason: "user",
    });
  });

  it("pauses only a sending one (409)", async () => {
    const world = emailCampaignWorld();
    const draft = await world.campaign();
    const sut = new PauseEmailCampaignUseCase(world.campaigns);
    await expect(sut.execute(ACCOUNT, draft.id, ORIGIN)).rejects.toMatchObject({
      code: "EMAIL_CAMPAIGN_INVALID_STATE",
    });
  });
});
