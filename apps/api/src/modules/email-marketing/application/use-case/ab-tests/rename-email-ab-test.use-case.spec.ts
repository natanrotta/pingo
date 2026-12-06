import {
  ACCOUNT,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { RenameEmailAbTestUseCase } from "./rename-email-ab-test.use-case";

describe("RenameEmailAbTestUseCase", () => {
  it("renames every variation of the test", async () => {
    const world = emailCampaignWorld();
    const [x, y] = world.audience.add(2);
    const a = await world.campaign({
      abTest: { name: "Velho" },
      contactIds: [x!.id],
    });
    const b = await world.campaign({
      abTest: { id: a.abTest!.id },
      contactIds: [y!.id],
    });
    const sut = new RenameEmailAbTestUseCase(world.campaigns);
    await sut.execute(ACCOUNT, a.abTest!.id, "Novo");
    for (const id of [a.id, b.id]) {
      expect(world.campaigns.campaigns.get(id)?.abTest?.name).toBe("Novo");
    }
  });

  it("404 for another account's test", async () => {
    const world = emailCampaignWorld();
    const a = await world.campaign({ abTest: { name: "T" } });
    const sut = new RenameEmailAbTestUseCase(world.campaigns);
    await expect(
      sut.execute("account-2", a.abTest!.id, "x"),
    ).rejects.toMatchObject({ code: "EMAIL_AB_TEST_NOT_FOUND" });
  });
});
