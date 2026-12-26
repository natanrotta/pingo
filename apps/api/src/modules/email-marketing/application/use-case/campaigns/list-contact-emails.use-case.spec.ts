import {
  ACCOUNT,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { ListContactEmailsUseCase } from "./list-contact-emails.use-case";

const sentWorld = async () => {
  const world = emailCampaignWorld();
  world.audience.add(2);
  await world.campaign({ action: "start", name: "Primeira" });
  await world.campaign({ action: "start", name: "Segunda" });
  const [contactId = "", otherId = ""] = [
    ...new Set(
      [...world.campaigns.recipients.values()].map((r) => r.contactId),
    ),
  ];
  const mine = [...world.campaigns.recipients.values()].filter(
    (r) => r.contactId === contactId,
  );
  const sut = new ListContactEmailsUseCase(world.campaigns, world.audience);
  return { ...world, sut, contactId, otherId, mine };
};

describe("ListContactEmailsUseCase", () => {
  it("lists what the contact was sent, the newest first, with what it did", async () => {
    const { sut, contactId, otherId, mine } = await sentWorld();
    const [first, second] = mine;
    first!.sentAt = new Date("2026-03-10T12:00:00Z");
    second!.sentAt = new Date("2026-03-11T12:00:00Z");
    second!.clickedAt = new Date("2026-03-11T13:00:00Z");

    const emails = await sut.execute(ACCOUNT, contactId);
    expect(emails.map(({ campaignName }) => campaignName)).toEqual([
      "Segunda",
      "Primeira",
    ]);
    expect(emails[0]?.events).toContainEqual({
      type: "CLICKED",
      count: 1,
      firstAt: "2026-03-11T13:00:00.000Z",
      lastAt: "2026-03-11T13:00:00.000Z",
    });
    // Still in the queue: nothing was sent to this one.
    expect(await sut.execute(ACCOUNT, otherId)).toEqual([]);
    expect(await sut.execute(ACCOUNT, contactId, 1)).toHaveLength(1);
  });

  it("a contact that is not the account's is not found", async () => {
    const { sut } = await sentWorld();
    await expect(sut.execute(ACCOUNT, "nobody")).rejects.toMatchObject({
      statusCode: 404,
      code: "CONTACT_NOT_FOUND",
    });
  });
});
