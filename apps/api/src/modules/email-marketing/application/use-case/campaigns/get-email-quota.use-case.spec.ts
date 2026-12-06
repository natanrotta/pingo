import {
  ACCOUNT,
  NOW,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { GetEmailQuotaUseCase } from "./get-email-quota.use-case";

describe("GetEmailQuotaUseCase", () => {
  it("counts the UTC day's sends against the limit", async () => {
    const world = emailCampaignWorld();
    world.audience.add(3);
    const sending = await world.campaign({ action: "start" });
    const rows = [...world.campaigns.recipients.values()].filter(
      (r) => r.campaignId === sending.id,
    );
    rows[0]!.status = "SENT";
    rows[0]!.sentAt = NOW;
    // Yesterday's does not count.
    rows[1]!.status = "SENT";
    rows[1]!.sentAt = new Date("2026-03-09T23:59:00Z");
    const sut = new GetEmailQuotaUseCase(world.campaigns, world.connections);
    expect(await sut.execute(ACCOUNT, NOW)).toEqual({
      connected: true,
      sentToday: 1,
      dailyLimit: 100,
      remaining: 99,
      resetsAt: "2026-03-11T00:00:00.000Z",
      sendingCampaigns: 1,
    });
  });

  it("has none left once MillionSend said the day is over", async () => {
    const world = emailCampaignWorld();
    await world.connections.pauseQuotaInternal(
      ACCOUNT,
      new Date("2026-03-11T00:00:00Z"),
    );
    const sut = new GetEmailQuotaUseCase(world.campaigns, world.connections);
    expect((await sut.execute(ACCOUNT, NOW)).remaining).toBe(0);
  });

  it("says when there is no connection", async () => {
    const world = emailCampaignWorld();
    await world.connections.delete(ACCOUNT);
    const sut = new GetEmailQuotaUseCase(world.campaigns, world.connections);
    expect(await sut.execute(ACCOUNT, NOW)).toMatchObject({
      connected: false,
      sentToday: 0,
    });
  });
});
