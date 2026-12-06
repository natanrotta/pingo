import {
  ACCOUNT,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { GetEmailCampaignUseCase } from "./get-email-campaign.use-case";

describe("GetEmailCampaignUseCase", () => {
  it("estimates the days left, sharing the limit with the others", async () => {
    const world = emailCampaignWorld();
    world.audience.add(150);
    const mine = await world.campaign({ action: "start" });
    await world.campaign({ action: "start", name: "Outra" });
    const sut = new GetEmailCampaignUseCase(world.campaigns, world.connections);
    // 150 of mine + 150 of the other, 100 a day.
    expect(await sut.execute(ACCOUNT, mine.id)).toMatchObject({
      id: mine.id,
      estimatedDays: 3,
      sharingWith: 1,
    });
  });

  it("has no estimate once finished or without a connection", async () => {
    const world = emailCampaignWorld();
    world.audience.add(1);
    const sending = await world.campaign({ action: "start" });
    const sut = new GetEmailCampaignUseCase(world.campaigns, world.connections);
    await world.campaigns.transition(ACCOUNT, sending.id, {
      from: ["SENDING"],
      to: "CANCELED",
    });
    expect((await sut.execute(ACCOUNT, sending.id)).estimatedDays).toBeNull();
    const draft = await world.campaign();
    await world.connections.delete(ACCOUNT);
    expect((await sut.execute(ACCOUNT, draft.id)).estimatedDays).toBeNull();
  });

  it("puts every variation of its test side by side, with its metrics", async () => {
    const world = emailCampaignWorld();
    const [x, y] = world.audience.add(2);
    const a = await world.campaign({
      abTest: { name: "T" },
      contactIds: [x!.id],
    });
    const b = await world.campaign({
      name: "B",
      abTest: { id: a.abTest!.id },
      contactIds: [y!.id],
    });
    const recipient = [...world.campaigns.recipients.values()].find(
      (row) => row.campaignId === b.id,
    )!;
    recipient.sentAt = new Date("2026-01-02T12:00:00Z");
    recipient.deliveredAt = new Date("2026-01-02T12:00:01Z");
    recipient.clickedAt = new Date("2026-01-02T12:05:00Z");
    const sut = new GetEmailCampaignUseCase(world.campaigns, world.connections);

    const detail = await sut.execute(ACCOUNT, a.id);
    expect(
      detail.abComparison.map((row) => [row.label, row.campaignId]),
    ).toEqual([
      ["A", a.id],
      ["B", b.id],
    ]);
    expect(detail.abComparison[1]!.metrics).toMatchObject({
      sent: 1,
      delivered: 1,
      clicked: 1,
      rates: { delivered: 1, clicked: 1 },
    });
    expect(detail.abComparison[0]!.metrics.rates.clicked).toBeNull();
  });

  it("has no comparison outside a test", async () => {
    const world = emailCampaignWorld();
    const draft = await world.campaign();
    const sut = new GetEmailCampaignUseCase(world.campaigns, world.connections);
    expect((await sut.execute(ACCOUNT, draft.id)).abComparison).toEqual([]);
  });

  it("404 for another account's campaign", async () => {
    const world = emailCampaignWorld();
    const draft = await world.campaign();
    const sut = new GetEmailCampaignUseCase(world.campaigns, world.connections);
    await expect(sut.execute("account-2", draft.id)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("keeps a campaign whose template was deleted (AC-9)", async () => {
    const world = emailCampaignWorld();
    world.audience.add(1);
    const sending = await world.campaign({ action: "start" });
    await world.templates.softDelete(ACCOUNT, world.template.id);
    const sut = new GetEmailCampaignUseCase(world.campaigns, world.connections);
    expect(await sut.execute(ACCOUNT, sending.id)).toMatchObject({
      templateDeleted: true,
      subject: world.template.subject,
    });
  });
});
