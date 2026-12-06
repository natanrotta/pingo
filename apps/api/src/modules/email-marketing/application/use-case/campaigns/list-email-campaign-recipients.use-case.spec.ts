import {
  ACCOUNT,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { ListEmailCampaignRecipientsUseCase } from "./list-email-campaign-recipients.use-case";

describe("ListEmailCampaignRecipientsUseCase", () => {
  it("pages by id, with each contact's name now", async () => {
    const world = emailCampaignWorld();
    const [a] = world.audience.add(3);
    const draft = await world.campaign();
    world.audience.remove(a!.id);
    const sut = new ListEmailCampaignRecipientsUseCase(
      world.campaigns,
      world.audience,
    );
    const first = await sut.execute(ACCOUNT, draft.id, { limit: 2 });
    expect(first.recipients.map((r) => r.name)).toEqual([null, "Pessoa 2"]);
    expect(first.recipients[0]?.email).toBe(a!.email);
    expect(first.nextCursor).toBe(first.recipients[1]?.id);
    const second = await sut.execute(ACCOUNT, draft.id, {
      limit: 2,
      cursor: first.nextCursor ?? undefined,
    });
    expect(second.recipients.map((r) => r.name)).toEqual(["Pessoa 3"]);
    expect(second.nextCursor).toBeNull();
  });

  it("filters by status, and hides another account's campaign", async () => {
    const world = emailCampaignWorld();
    world.audience.add(2);
    const draft = await world.campaign();
    const sut = new ListEmailCampaignRecipientsUseCase(
      world.campaigns,
      world.audience,
    );
    expect(
      (await sut.execute(ACCOUNT, draft.id, { limit: 50, status: "SENT" }))
        .recipients,
    ).toEqual([]);
    await expect(
      sut.execute("account-2", draft.id, { limit: 50 }),
    ).rejects.toMatchObject({ code: "EMAIL_CAMPAIGN_NOT_FOUND" });
  });
});
