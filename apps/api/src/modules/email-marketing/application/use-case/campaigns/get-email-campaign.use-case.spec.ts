import {
  ACCOUNT,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { GetEmailCampaignUseCase } from "./get-email-campaign.use-case";

describe("GetEmailCampaignUseCase", () => {
  it("estimates the days left, sharing the limit with the others", async () => {
    const world = emailCampaignWorld();
    world.audience.add(150);
    const mine = await world.campaign({ action: "start" });
    await world.campaign({ action: "start", name: "Outra" });
    const sut = new GetEmailCampaignUseCase(world.campaigns, world.connections);
    // 150 of mine + 150 of the other, 100 a day.
    expect(await sut.execute(ACCOUNT, mine.id)).toMatchObject({
      id: mine.id,
      estimatedDays: 3,
      sharingWith: 1,
    });
  });

  it("has no estimate once finished or without a connection", async () => {
    const world = emailCampaignWorld();
    world.audience.add(1);
    const sending = await world.campaign({ action: "start" });
    const sut = new GetEmailCampaignUseCase(world.campaigns, world.connections);
    await world.campaigns.transition(ACCOUNT, sending.id, {
      from: ["SENDING"],
      to: "CANCELED",
    });
    expect((await sut.execute(ACCOUNT, sending.id)).estimatedDays).toBeNull();
    const draft = await world.campaign();
    await world.connections.delete(ACCOUNT);
    expect((await sut.execute(ACCOUNT, draft.id)).estimatedDays).toBeNull();
  });

  it("404 for another account's campaign", async () => {
    const world = emailCampaignWorld();
    const draft = await world.campaign();
    const sut = new GetEmailCampaignUseCase(world.campaigns, world.connections);
    await expect(sut.execute("account-2", draft.id)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("keeps a campaign whose template was deleted (AC-9)", async () => {
    const world = emailCampaignWorld();
    world.audience.add(1);
    const sending = await world.campaign({ action: "start" });
    await world.templates.softDelete(ACCOUNT, world.template.id);
    const sut = new GetEmailCampaignUseCase(world.campaigns, world.connections);
    expect(await sut.execute(ACCOUNT, sending.id)).toMatchObject({
      templateDeleted: true,
      subject: world.template.subject,
    });
  });
});
