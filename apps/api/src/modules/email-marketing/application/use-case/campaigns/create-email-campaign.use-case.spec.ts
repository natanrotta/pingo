import { EMAIL_CAMPAIGN_LIMITS } from "@pingo/shared-types";
import {
  ACCOUNT,
  IN_AN_HOUR,
  NOW,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";

describe("CreateEmailCampaignUseCase", () => {
  it("saves a draft with its audience and no copy yet", async () => {
    const world = emailCampaignWorld();
    world.audience.add(3);
    const draft = await world.campaign();
    expect(draft).toMatchObject({
      status: "DRAFT",
      subject: null,
      counts: { QUEUED: 3, total: 3 },
    });
  });

  it("refuses a campaign past the account's open ones (409), counting only open ones", async () => {
    const world = emailCampaignWorld();
    const max = EMAIL_CAMPAIGN_LIMITS.maxOpenCampaigns;
    for (let i = 0; i < max; i++) await world.campaign();
    await expect(world.campaign()).rejects.toMatchObject({
      statusCode: 409,
      code: "EMAIL_CAMPAIGN_LIMIT_REACHED",
      details: { max },
    });
    const [first] = [...world.campaigns.campaigns.values()];
    await world.campaigns.cancel(ACCOUNT, first!.id, ["DRAFT"]);
    await expect(world.campaign()).resolves.toMatchObject({ status: "DRAFT" });
    // Another account is not counted.
    expect(await world.campaigns.countOpen("account-2")).toBe(0);
  });

  it("saves neither a contact without an e-mail nor an unsubscribed one", async () => {
    const world = emailCampaignWorld();
    world.audience.add(2);
    world.audience.add(1, { emailUnsubscribed: true });
    expect((await world.campaign()).counts.total).toBe(2);
  });

  it("saves everyone a campaign filter selects, server-side", async () => {
    const world = emailCampaignWorld();
    const [a, b, c] = world.audience.add(3);
    world.audience.participations.push(
      { campaignId: "c1", contactId: a!.id },
      { campaignId: "c1", contactId: b!.id },
    );
    const draft = await world.campaign({
      audience: {
        kind: "filter",
        tagMatch: "any",
        campaigns: { notParticipated: ["c1"] },
      },
    });
    expect(
      [...world.campaigns.recipients.values()]
        .filter((r) => r.campaignId === draft.id)
        .map((r) => r.contactId),
    ).toEqual([c!.id]);
  });

  it("never saves a contact without an e-mail", async () => {
    const world = emailCampaignWorld();
    world.audience.add(2);
    world.audience.add(1, { email: null });
    expect((await world.campaign()).counts.total).toBe(2);
  });

  it("starts now: SENDING, started, the template's copy", async () => {
    const world = emailCampaignWorld();
    world.audience.add(1);
    const started = await world.campaign({ action: "start" });
    expect(started).toMatchObject({
      status: "SENDING",
      startedAt: NOW.toISOString(),
      subject: world.template.subject,
    });
  });

  it("schedules with the copy taken now", async () => {
    const world = emailCampaignWorld();
    world.audience.add(1);
    const scheduled = await world.campaign({
      action: "schedule",
      scheduledAt: IN_AN_HOUR,
    });
    expect(scheduled).toMatchObject({
      status: "SCHEDULED",
      scheduledAt: IN_AN_HOUR.toISOString(),
      subject: world.template.subject,
    });
  });

  it.each([
    ["too_soon", new Date(NOW.getTime() + 4 * 60_000)],
    ["too_far", new Date(NOW.getTime() + 91 * 24 * 3600_000)],
  ])("refuses a schedule %s (422)", async (reason, scheduledAt) => {
    const world = emailCampaignWorld();
    world.audience.add(1);
    await expect(
      world.campaign({ action: "schedule", scheduledAt }),
    ).rejects.toMatchObject({
      statusCode: 422,
      code: "EMAIL_CAMPAIGN_SCHEDULE_INVALID",
      details: { reason },
    });
  });

  it("needs a connection and someone to send to, unless a draft", async () => {
    const world = emailCampaignWorld();
    await expect(world.campaign({ action: "start" })).rejects.toMatchObject({
      code: "EMAIL_CAMPAIGN_AUDIENCE_EMPTY",
    });
    await expect(world.campaign()).resolves.toMatchObject({ status: "DRAFT" });
    world.audience.add(1);
    await world.connections.delete(ACCOUNT);
    await expect(world.campaign({ action: "start" })).rejects.toMatchObject({
      code: "EMAIL_PROVIDER_NOT_CONNECTED",
    });
  });

  it("refuses an audience larger than a campaign takes", async () => {
    const world = emailCampaignWorld();
    world.audience.add(EMAIL_CAMPAIGN_LIMITS.maxRecipients + 1);
    await expect(world.campaign()).rejects.toMatchObject({
      statusCode: 422,
      code: "EMAIL_CAMPAIGN_AUDIENCE_TOO_LARGE",
    });
  });

  it("refuses a template of another account (404)", async () => {
    const world = emailCampaignWorld();
    const other = world.templates.seed({ accountId: "account-2" });
    await expect(
      world.campaign({ templateId: other.id }),
    ).rejects.toMatchObject({ code: "EMAIL_TEMPLATE_NOT_FOUND" });
  });
});
