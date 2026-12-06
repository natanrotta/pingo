import {
  ACCOUNT,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { FindEmailAbTakenUseCase } from "./find-email-ab-taken.use-case";

describe("FindEmailAbTakenUseCase", () => {
  it("says which contacts another variation has, and its letter", async () => {
    const world = emailCampaignWorld();
    const [x, y, z] = world.audience.add(3);
    const a = await world.campaign({
      abTest: { name: "T" },
      contactIds: [x!.id],
    });
    const b = await world.campaign({
      abTest: { id: a.abTest!.id },
      contactIds: [y!.id],
    });
    const sut = new FindEmailAbTakenUseCase(world.campaigns);
    const ids = [x!.id, y!.id, z!.id];
    expect(
      await sut.execute(ACCOUNT, a.abTest!.id, { contactIds: ids }),
    ).toEqual({
      taken: [
        { contactId: x!.id, label: "A" },
        { contactId: y!.id, label: "B" },
      ],
    });
    // Editing B: its own contacts are not taken.
    expect(
      await sut.execute(ACCOUNT, a.abTest!.id, {
        contactIds: ids,
        campaignId: b.id,
      }),
    ).toEqual({ taken: [{ contactId: x!.id, label: "A" }] });
    expect(
      await sut.execute("account-2", a.abTest!.id, { contactIds: ids }),
    ).toEqual({ taken: [] });
  });
});
