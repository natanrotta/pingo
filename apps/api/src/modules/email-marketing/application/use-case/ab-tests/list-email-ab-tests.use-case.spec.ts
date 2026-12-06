import {
  ACCOUNT,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { ListEmailAbTestsUseCase } from "./list-email-ab-tests.use-case";

describe("ListEmailAbTestsUseCase", () => {
  it("groups the account's variations by test, by letter", async () => {
    const world = emailCampaignWorld();
    const [x, y] = world.audience.add(2);
    const a = await world.campaign({
      name: "A",
      abTest: { name: "Assunto" },
      contactIds: [x!.id],
    });
    const b = await world.campaign({
      name: "B",
      abTest: { id: a.abTest!.id },
      contactIds: [y!.id],
    });
    await world.campaign({ name: "Única" });
    const sut = new ListEmailAbTestsUseCase(world.campaigns);
    expect(await sut.execute(ACCOUNT)).toEqual([
      {
        id: a.abTest!.id,
        name: "Assunto",
        variations: [
          {
            campaignId: a.id,
            name: "A",
            label: "A",
            status: "DRAFT",
            recipients: 1,
          },
          {
            campaignId: b.id,
            name: "B",
            label: "B",
            status: "DRAFT",
            recipients: 1,
          },
        ],
      },
    ]);
    expect(await sut.execute("account-2")).toEqual([]);
  });
});
