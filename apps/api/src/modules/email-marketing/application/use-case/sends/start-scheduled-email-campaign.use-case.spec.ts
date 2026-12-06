import {
  ACCOUNT,
  IN_AN_HOUR,
  NOW,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { mockLoggerProvider } from "@test/mocks/providers.mock";
import { StartScheduledEmailCampaignUseCase } from "./start-scheduled-email-campaign.use-case";

describe("StartScheduledEmailCampaignUseCase", () => {
  const setup = async () => {
    const world = emailCampaignWorld();
    world.audience.add(1);
    const scheduled = await world.campaign({
      action: "schedule",
      scheduledAt: IN_AN_HOUR,
    });
    world.sendQueue.sends.length = 0;
    const sut = new StartScheduledEmailCampaignUseCase(
      world.campaigns,
      world.sendQueue,
      mockLoggerProvider(),
    );
    return { ...world, scheduled, sut };
  };

  it("starts a scheduled campaign at its time, not before (AC-4), and asks for its sends", async () => {
    const { sut, scheduled, campaigns, sendQueue } = await setup();

    expect(await sut.execute(scheduled.id, NOW)).toBe(false);
    expect(campaigns.campaigns.get(scheduled.id)?.status).toBe("SCHEDULED");
    expect(sendQueue.sends).toEqual([]);

    expect(await sut.execute(scheduled.id, IN_AN_HOUR)).toBe(true);
    expect(campaigns.campaigns.get(scheduled.id)).toMatchObject({
      status: "SENDING",
      startedAt: IN_AN_HOUR,
      accountId: ACCOUNT,
    });
    expect(sendQueue.sends).toEqual([{ accountId: ACCOUNT }]);
  });

  it("does nothing for a job that came late: started, unscheduled or gone", async () => {
    const { sut, scheduled, campaigns, sendQueue } = await setup();
    await sut.execute(scheduled.id, IN_AN_HOUR);
    expect(await sut.execute(scheduled.id, IN_AN_HOUR)).toBe(false);

    campaigns.campaigns.get(scheduled.id)!.status = "DRAFT";
    expect(await sut.execute(scheduled.id, IN_AN_HOUR)).toBe(false);
    expect(await sut.execute("missing", IN_AN_HOUR)).toBe(false);
    expect(sendQueue.sends).toHaveLength(1);
  });
});
