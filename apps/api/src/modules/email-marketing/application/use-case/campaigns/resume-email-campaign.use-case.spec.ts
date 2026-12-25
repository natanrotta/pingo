import { userOrigin } from "@modules/activity/domain/value-object/actor";
import {
  ACCOUNT,
  IN_AN_HOUR,
  NOW,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { ResumeEmailCampaignUseCase } from "./resume-email-campaign.use-case";

const ORIGIN = userOrigin("u");

describe("ResumeEmailCampaignUseCase", () => {
  it("sends a paused campaign again, its reason cleared", async () => {
    const world = emailCampaignWorld();
    world.audience.add(1);
    const sending = await world.campaign({ action: "start" });
    await world.campaigns.pauseAll(ACCOUNT, ["SENDING"], "user");
    const sut = new ResumeEmailCampaignUseCase(
      world.campaigns,
      world.connections,
      world.sendQueue,
    );
    const later = new Date(NOW.getTime() + 3600_000);
    expect(await sut.execute(ACCOUNT, sending.id, ORIGIN, later)).toMatchObject(
      {
        status: "SENDING",
        pausedReason: null,
        // It keeps the time it started.
        startedAt: NOW.toISOString(),
      },
    );
  });

  it("starts now one paused before its time (a disconnection)", async () => {
    const world = emailCampaignWorld();
    world.audience.add(1);
    const scheduled = await world.campaign({
      action: "schedule",
      scheduledAt: IN_AN_HOUR,
    });
    await world.campaigns.pauseAll(ACCOUNT, ["SCHEDULED"], "disconnected");
    const sut = new ResumeEmailCampaignUseCase(
      world.campaigns,
      world.connections,
      world.sendQueue,
    );
    expect(await sut.execute(ACCOUNT, scheduled.id, ORIGIN, NOW)).toMatchObject(
      {
        status: "SENDING",
        startedAt: NOW.toISOString(),
        // No schedule left on a campaign that sends.
        scheduledAt: null,
      },
    );
  });

  it("resumes only a paused one, and only connected", async () => {
    const world = emailCampaignWorld();
    world.audience.add(1);
    const sending = await world.campaign({ action: "start" });
    const sut = new ResumeEmailCampaignUseCase(
      world.campaigns,
      world.connections,
      world.sendQueue,
    );
    await expect(
      sut.execute(ACCOUNT, sending.id, ORIGIN),
    ).rejects.toMatchObject({
      code: "EMAIL_CAMPAIGN_INVALID_STATE",
    });
    await world.campaigns.pauseAll(ACCOUNT, ["SENDING"], "disconnected");
    await world.connections.delete(ACCOUNT);
    await expect(
      sut.execute(ACCOUNT, sending.id, ORIGIN),
    ).rejects.toMatchObject({
      code: "EMAIL_PROVIDER_NOT_CONNECTED",
    });
  });

  it("asks the queue for the account's sends", async () => {
    const world = emailCampaignWorld();
    world.audience.add(1);
    const sending = await world.campaign({ action: "start" });
    await world.campaigns.pauseAll(ACCOUNT, ["SENDING"], "user");
    world.sendQueue.sends.length = 0;
    await new ResumeEmailCampaignUseCase(
      world.campaigns,
      world.connections,
      world.sendQueue,
    ).execute(ACCOUNT, sending.id, ORIGIN, NOW);
    expect(world.sendQueue.sends).toEqual([{ accountId: ACCOUNT }]);
  });
});
