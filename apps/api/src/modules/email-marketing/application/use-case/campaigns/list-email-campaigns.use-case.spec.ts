import {
  ACCOUNT,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { ListEmailCampaignsUseCase } from "./list-email-campaigns.use-case";

describe("ListEmailCampaignsUseCase", () => {
  it("lists the account's campaigns, the newest first, by status", async () => {
    const world = emailCampaignWorld();
    world.audience.add(1);
    const first = await world.campaign({ name: "Primeira" });
    const second = await world.campaign({ name: "Segunda", action: "start" });
    await world.campaigns.create("account-2", {
      name: "Outra conta",
      templateId: world.template.id,
      abTest: null,
      status: "DRAFT",
      copy: null,
      scheduledAt: null,
      startedAt: null,
      recipients: [],
    });
    const sut = new ListEmailCampaignsUseCase(world.campaigns);
    expect((await sut.execute(ACCOUNT, {})).map((c) => c.id)).toEqual([
      second.id,
      first.id,
    ]);
    expect(
      (await sut.execute(ACCOUNT, { status: "DRAFT" })).map((c) => c.id),
    ).toEqual([first.id]);
  });
});
