import {
  ACCOUNT,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import {
  SplitEmailAbTestUseCase,
  evenSizes,
  shuffled,
} from "./split-email-ab-test.use-case";

const UNKNOWN = "0b6b3c38-0d68-4ab4-a6a4-8a0b6c4b9e57";
const ALL = { kind: "filter", tagMatch: "any" } as const;

describe("evenSizes", () => {
  it("differs by one at most, the remainder to the first letters", () => {
    expect(evenSizes(10, 3)).toEqual([4, 3, 3]);
    expect(evenSizes(11, 4)).toEqual([3, 3, 3, 2]);
    expect(evenSizes(2, 3)).toEqual([1, 1, 0]);
  });
});

describe("shuffled", () => {
  it("keeps every item, in another order", () => {
    const items = [1, 2, 3, 4];
    const out = shuffled(items, () => 0);
    expect(out).toEqual([2, 3, 4, 1]);
    expect(items).toEqual([1, 2, 3, 4]);
  });
});

describe("SplitEmailAbTestUseCase", () => {
  const setup = () => {
    const world = emailCampaignWorld();
    const sut = new SplitEmailAbTestUseCase(world.campaigns, world.audience);
    return { ...world, sut };
  };

  it("divides the audience evenly among the draft variations", async () => {
    const { sut, audience, campaign, campaigns } = setup();
    audience.add(10);
    audience.add(1, { email: null });
    const a = await campaign({
      abTest: { name: "T" },
      contactIds: [audience.contacts[0]!.id],
    });
    const testId = a.abTest!.id;
    await campaign({
      abTest: { id: testId },
      contactIds: [audience.contacts[1]!.id],
    });
    await campaign({
      abTest: { id: testId },
      contactIds: [audience.contacts[2]!.id],
    });

    const split = await sut.execute(ACCOUNT, testId, ALL);

    expect(split.variations.map((v) => [v.label, v.recipients])).toEqual([
      ["A", 4],
      ["B", 3],
      ["C", 3],
    ]);
    expect(split).toMatchObject({ withoutEmail: 1, inOtherVariation: 0 });
    // Every contact lands in exactly one variation.
    const contacts = [...campaigns.recipients.values()].map((r) => r.contactId);
    expect(new Set(contacts).size).toBe(10);
    expect(contacts).toHaveLength(10);
  });

  it("leaves a variation that left DRAFT, and its contacts, alone", async () => {
    const { sut, audience, campaign, campaigns } = setup();
    const contacts = audience.add(7);
    const sending = await campaign({
      abTest: { name: "T" },
      contactIds: [contacts[0]!.id],
      action: "start",
    });
    const testId = sending.abTest!.id;
    const b = await campaign({
      abTest: { id: testId },
      contactIds: [contacts[1]!.id],
    });
    const c = await campaign({
      abTest: { id: testId },
      contactIds: [contacts[2]!.id],
    });

    const split = await sut.execute(ACCOUNT, testId, ALL);

    expect(split.inOtherVariation).toBe(1);
    expect(split.variations.map((v) => [v.campaignId, v.recipients])).toEqual([
      [b.id, 3],
      [c.id, 3],
    ]);
    const ofSending = [...campaigns.recipients.values()].filter(
      (r) => r.campaignId === sending.id,
    );
    expect(ofSending.map((r) => r.contactId)).toEqual([contacts[0]!.id]);
  });

  it("refuses a test without drafts (409) or unknown (404)", async () => {
    const { sut, audience, campaign } = setup();
    audience.add(1);
    const sending = await campaign({ abTest: { name: "T" }, action: "start" });
    await expect(
      sut.execute(ACCOUNT, sending.abTest!.id, ALL),
    ).rejects.toMatchObject({ code: "EMAIL_CAMPAIGN_INVALID_STATE" });
    await expect(sut.execute(ACCOUNT, UNKNOWN, ALL)).rejects.toMatchObject({
      code: "EMAIL_AB_TEST_NOT_FOUND",
    });
    await expect(
      sut.execute("account-2", sending.abTest!.id, ALL),
    ).rejects.toMatchObject({ code: "EMAIL_AB_TEST_NOT_FOUND" });
  });
});
