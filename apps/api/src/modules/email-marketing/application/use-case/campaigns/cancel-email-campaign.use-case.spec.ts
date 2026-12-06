import {
  ACCOUNT,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { CancelEmailCampaignUseCase } from "./cancel-email-campaign.use-case";

describe("CancelEmailCampaignUseCase", () => {
  it("cancels a campaign for good", async () => {
    const world = emailCampaignWorld();
    world.audience.add(1);
    const sending = await world.campaign({ action: "start" });
    const sut = new CancelEmailCampaignUseCase(world.campaigns);
    expect(await sut.execute(ACCOUNT, sending.id)).toMatchObject({
      status: "CANCELED",
    });
    await expect(sut.execute(ACCOUNT, sending.id)).rejects.toMatchObject({
      code: "EMAIL_CAMPAIGN_INVALID_STATE",
      details: { status: "CANCELED" },
    });
  });

  it("settles what was not sent as SKIPPED canceled, in the same step", async () => {
    const world = emailCampaignWorld();
    world.audience.add(3);
    const sending = await world.campaign({ action: "start" });
    const [first, second] = [...world.campaigns.recipients.values()];
    if (!first || !second) throw new Error("no recipients");
    first.status = "SENT";
    second.status = "SENDING";
    const sut = new CancelEmailCampaignUseCase(world.campaigns);

    const canceled = await sut.execute(ACCOUNT, sending.id);

    expect(canceled.counts).toMatchObject({
      QUEUED: 0,
      SENDING: 0,
      SENT: 1,
      SKIPPED: 2,
    });
    expect(
      [...world.campaigns.recipients.values()]
        .filter((r) => r.status === "SKIPPED")
        .map((r) => r.error),
    ).toEqual(["canceled", "canceled"]);
  });

  it("frees a canceled variation's unsent contacts for another variation of the test", async () => {
    const world = emailCampaignWorld();
    const [ana] = world.audience.add(1);
    if (!ana) throw new Error("no contact");
    const a = await world.campaign({
      contactIds: [ana.id],
      abTest: { name: "Assunto" },
    });
    const testId = a.abTest?.id as string;
    await expect(
      world.campaign({ contactIds: [ana.id], abTest: { id: testId } }),
    ).rejects.toMatchObject({ code: "EMAIL_AB_CONTACT_CONFLICT" });

    await new CancelEmailCampaignUseCase(world.campaigns).execute(
      ACCOUNT,
      a.id,
    );

    const b = await world.campaign({
      contactIds: [ana.id],
      abTest: { id: testId },
    });
    expect(b.counts.total).toBe(1);
  });

  it("does not cancel another account's campaign", async () => {
    const world = emailCampaignWorld();
    const draft = await world.campaign();
    const sut = new CancelEmailCampaignUseCase(world.campaigns);
    await expect(sut.execute("account-2", draft.id)).rejects.toMatchObject({
      code: "EMAIL_CAMPAIGN_NOT_FOUND",
    });
  });
});
