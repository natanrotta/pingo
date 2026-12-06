import {
  ACCOUNT,
  IN_AN_HOUR,
  NOW,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { ScheduleEmailCampaignUseCase } from "./schedule-email-campaign.use-case";

const LATER = new Date(IN_AN_HOUR.getTime() + 24 * 3600_000);

const setup = () => {
  const world = emailCampaignWorld();
  const sut = new ScheduleEmailCampaignUseCase(
    world.campaigns,
    world.templates,
    world.connections,
  );
  return { ...world, sut };
};

describe("ScheduleEmailCampaignUseCase", () => {
  it("schedules a draft, copying its template then", async () => {
    const { sut, campaign, audience, template } = setup();
    audience.add(2);
    const draft = await campaign();
    const scheduled = await sut.execute(ACCOUNT, draft.id, IN_AN_HOUR, NOW);
    expect(scheduled).toMatchObject({
      status: "SCHEDULED",
      scheduledAt: IN_AN_HOUR.toISOString(),
      subject: template.subject,
    });
  });

  it("moves a scheduled campaign, keeping its copy", async () => {
    const { sut, campaign, audience, templates, template } = setup();
    audience.add(1);
    const scheduled = await campaign({
      action: "schedule",
      scheduledAt: IN_AN_HOUR,
    });
    // An edit of the template after scheduling changes nothing (AC-9).
    const original = template.subject;
    templates.rows.get(template.id)!.subject = "Mudou";
    const moved = await sut.execute(ACCOUNT, scheduled.id, LATER, NOW);
    expect(moved).toMatchObject({
      scheduledAt: LATER.toISOString(),
      subject: original,
    });
  });

  it.each([
    ["too_soon", new Date(NOW.getTime() + 60_000)],
    ["too_far", new Date(NOW.getTime() + 100 * 24 * 3600_000)],
  ])("refuses a time %s (422)", async (reason, at) => {
    const { sut, campaign, audience } = setup();
    audience.add(1);
    const draft = await campaign();
    await expect(sut.execute(ACCOUNT, draft.id, at, NOW)).rejects.toMatchObject(
      {
        statusCode: 422,
        details: { reason },
      },
    );
  });

  it("reschedules only a draft or a scheduled campaign (409)", async () => {
    const { sut, campaign, audience } = setup();
    audience.add(1);
    const sending = await campaign({ action: "start" });
    await expect(
      sut.execute(ACCOUNT, sending.id, IN_AN_HOUR, NOW),
    ).rejects.toMatchObject({ code: "EMAIL_CAMPAIGN_INVALID_STATE" });
  });

  it("refuses an empty draft", async () => {
    const { sut, campaign } = setup();
    const draft = await campaign();
    await expect(
      sut.execute(ACCOUNT, draft.id, IN_AN_HOUR, NOW),
    ).rejects.toMatchObject({ code: "EMAIL_CAMPAIGN_AUDIENCE_EMPTY" });
  });

  it("moves every scheduled variation of a test together", async () => {
    const { sut, campaign, audience, campaigns } = setup();
    const [a, b] = audience.add(2);
    const first = await campaign({
      abTest: { name: "T" },
      contactIds: [a!.id],
      action: "schedule",
      scheduledAt: IN_AN_HOUR,
    });
    const second = await campaign({
      abTest: { id: first.abTest!.id },
      contactIds: [b!.id],
      action: "schedule",
      scheduledAt: IN_AN_HOUR,
    });
    await sut.execute(ACCOUNT, first.id, LATER, NOW);
    expect(campaigns.campaigns.get(second.id)?.scheduledAt).toEqual(LATER);
  });

  it("is a 409 when the test's variations left SCHEDULED while it was moved", async () => {
    const { sut, campaign, audience, campaigns } = setup();
    const [a] = audience.add(1);
    const first = await campaign({
      abTest: { name: "T" },
      contactIds: [a!.id],
      action: "schedule",
      scheduledAt: IN_AN_HOUR,
    });
    campaigns.rescheduleTest = async () => 0;
    await expect(
      sut.execute(ACCOUNT, first.id, LATER, NOW),
    ).rejects.toMatchObject({ code: "EMAIL_CAMPAIGN_INVALID_STATE" });
  });

  it("schedules a draft variation only at the test's time (409)", async () => {
    const { sut, campaign, audience } = setup();
    const [a, b] = audience.add(2);
    const first = await campaign({
      abTest: { name: "T" },
      contactIds: [a!.id],
      action: "schedule",
      scheduledAt: IN_AN_HOUR,
    });
    const draft = await campaign({
      abTest: { id: first.abTest!.id },
      contactIds: [b!.id],
    });
    await expect(
      sut.execute(ACCOUNT, draft.id, LATER, NOW),
    ).rejects.toMatchObject({ code: "EMAIL_AB_SCHEDULE_MISMATCH" });
    await expect(
      sut.execute(ACCOUNT, draft.id, IN_AN_HOUR, NOW),
    ).resolves.toMatchObject({ status: "SCHEDULED" });
  });
});
