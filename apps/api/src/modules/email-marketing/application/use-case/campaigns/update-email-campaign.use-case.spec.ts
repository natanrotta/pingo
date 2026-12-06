import {
  ACCOUNT,
  IN_AN_HOUR,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { UpdateEmailCampaignUseCase } from "./update-email-campaign.use-case";

const setup = () => {
  const world = emailCampaignWorld();
  const sut = new UpdateEmailCampaignUseCase(
    world.campaigns,
    world.templates,
    world.audience,
  );
  return { ...world, sut };
};

describe("UpdateEmailCampaignUseCase", () => {
  it("renames a draft and replaces its audience whole", async () => {
    const { sut, campaign, audience } = setup();
    const [a, b, c] = audience.add(3);
    const draft = await campaign({ contactIds: [a!.id, b!.id] });
    const updated = await sut.execute(ACCOUNT, draft.id, {
      name: "Nova",
      audience: { kind: "contacts", contactIds: [c!.id] },
    });
    expect(updated).toMatchObject({ name: "Nova", counts: { total: 1 } });
  });

  it("re-copies a scheduled campaign's template when it changes", async () => {
    const { sut, campaign, audience, templates } = setup();
    audience.add(1);
    const scheduled = await campaign({
      action: "schedule",
      scheduledAt: IN_AN_HOUR,
    });
    const other = templates.seed({ accountId: ACCOUNT, subject: "Outro" });
    const updated = await sut.execute(ACCOUNT, scheduled.id, {
      templateId: other.id,
    });
    expect(updated).toMatchObject({ templateId: other.id, subject: "Outro" });
  });

  it("refuses an empty audience for a scheduled campaign", async () => {
    const { sut, campaign, audience } = setup();
    audience.add(1);
    const scheduled = await campaign({
      action: "schedule",
      scheduledAt: IN_AN_HOUR,
    });
    await expect(
      sut.execute(ACCOUNT, scheduled.id, {
        audience: { kind: "filter", search: "ninguém", tagMatch: "any" },
      }),
    ).rejects.toMatchObject({ code: "EMAIL_CAMPAIGN_AUDIENCE_EMPTY" });
  });

  it("changes nothing once it is sending (409)", async () => {
    const { sut, campaign, audience } = setup();
    audience.add(1);
    const sending = await campaign({ action: "start" });
    await expect(
      sut.execute(ACCOUNT, sending.id, { name: "x" }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "EMAIL_CAMPAIGN_INVALID_STATE",
    });
  });

  it("keeps a variation's contacts out of the others (409)", async () => {
    const { sut, campaign, audience } = setup();
    const [a, b] = audience.add(2);
    const first = await campaign({
      abTest: { name: "T" },
      contactIds: [a!.id],
    });
    const second = await campaign({
      abTest: { id: first.abTest!.id },
      contactIds: [b!.id],
    });
    await expect(
      sut.execute(ACCOUNT, second.id, {
        audience: { kind: "contacts", contactIds: [a!.id, b!.id] },
      }),
    ).rejects.toMatchObject({ code: "EMAIL_AB_CONTACT_CONFLICT" });
    // Its own contacts are not a conflict.
    await expect(
      sut.execute(ACCOUNT, second.id, {
        audience: { kind: "contacts", contactIds: [b!.id] },
      }),
    ).resolves.toMatchObject({ counts: { total: 1 } });
  });

  it("does not see another account's campaign (404)", async () => {
    const { sut, campaign, audience } = setup();
    audience.add(1);
    const draft = await campaign();
    await expect(
      sut.execute("account-2", draft.id, { name: "x" }),
    ).rejects.toMatchObject({ code: "EMAIL_CAMPAIGN_NOT_FOUND" });
  });
});
