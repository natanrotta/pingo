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
    world.sendQueue,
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

  it("is a 409 when it left SCHEDULED while it was moved", async () => {
    const { sut, campaign, audience, campaigns } = setup();
    audience.add(1);
    const first = await campaign({
      action: "schedule",
      scheduledAt: IN_AN_HOUR,
    });
    campaigns.transition = async () => false;
    await expect(
      sut.execute(ACCOUNT, first.id, LATER, NOW),
    ).rejects.toMatchObject({ code: "EMAIL_CAMPAIGN_INVALID_STATE" });
  });

  it("asks the queue to start it at its time, and again at a new one", async () => {
    const { sut, campaign, audience, sendQueue } = setup();
    audience.add(1);
    const draft = await campaign();
    await sut.execute(ACCOUNT, draft.id, IN_AN_HOUR, NOW);
    await sut.execute(ACCOUNT, draft.id, LATER, NOW);
    expect(sendQueue.starts).toEqual([
      { campaignId: draft.id, scheduledAt: IN_AN_HOUR },
      { campaignId: draft.id, scheduledAt: LATER },
    ]);
  });
});
