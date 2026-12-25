import { userOrigin } from "@modules/activity/domain/value-object/actor";
import {
  ACCOUNT,
  IN_AN_HOUR,
  NOW,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { StartEmailCampaignUseCase } from "./start-email-campaign.use-case";

const ORIGIN = userOrigin("u");

const setup = () => {
  const world = emailCampaignWorld();
  const sut = new StartEmailCampaignUseCase(
    world.campaigns,
    world.templates,
    world.connections,
    world.sendQueue,
  );
  return { ...world, sut };
};

describe("StartEmailCampaignUseCase", () => {
  it("starts a draft now, with the template's copy", async () => {
    const { sut, campaign, audience, template } = setup();
    audience.add(1);
    const draft = await campaign();
    expect(await sut.execute(ACCOUNT, draft.id, ORIGIN, NOW)).toMatchObject({
      status: "SENDING",
      startedAt: NOW.toISOString(),
      subject: template.subject,
    });
  });

  it("sends a scheduled one now with the copy it took", async () => {
    const { sut, campaign, audience, templates, template } = setup();
    audience.add(1);
    const scheduled = await campaign({
      action: "schedule",
      scheduledAt: IN_AN_HOUR,
    });
    const original = template.subject;
    templates.rows.get(template.id)!.subject = "Mudou";
    expect(await sut.execute(ACCOUNT, scheduled.id, ORIGIN, NOW)).toMatchObject(
      {
        status: "SENDING",
        scheduledAt: null,
        subject: original,
      },
    );
  });

  it("refuses one already sending, and an empty one", async () => {
    const { sut, campaign, audience } = setup();
    const empty = await campaign();
    await expect(
      sut.execute(ACCOUNT, empty.id, ORIGIN, NOW),
    ).rejects.toMatchObject({
      code: "EMAIL_CAMPAIGN_AUDIENCE_EMPTY",
    });
    audience.add(1);
    const sending = await campaign({ action: "start" });
    await expect(
      sut.execute(ACCOUNT, sending.id, ORIGIN, NOW),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "EMAIL_CAMPAIGN_INVALID_STATE",
    });
  });

  it("needs the connection", async () => {
    const { sut, campaign, audience, connections } = setup();
    audience.add(1);
    const draft = await campaign();
    await connections.delete(ACCOUNT);
    await expect(
      sut.execute(ACCOUNT, draft.id, ORIGIN, NOW),
    ).rejects.toMatchObject({
      code: "EMAIL_PROVIDER_NOT_CONNECTED",
    });
  });

  it("asks the queue for the account's sends", async () => {
    const { sut, campaign, audience, sendQueue } = setup();
    audience.add(1);
    const draft = await campaign();
    await sut.execute(ACCOUNT, draft.id, ORIGIN, NOW);
    expect(sendQueue.sends).toEqual([{ accountId: ACCOUNT }]);
  });
});
