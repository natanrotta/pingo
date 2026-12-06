import { HmacUnsubscribeLinks } from "@modules/email-marketing/infrastructure/provider/hmac-unsubscribe-links.provider";
import {
  ACCOUNT,
  NOW,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { mockLoggerProvider } from "@test/mocks/providers.mock";
import { UnsubscribeEmailRecipientUseCase } from "./unsubscribe-email-recipient.use-case";

const setup = async () => {
  const world = emailCampaignWorld();
  const [ana, bia] = world.audience.add(2);
  const campaign = await world.campaign({ action: "start" });
  const links = new HmacUnsubscribeLinks(["secret"], "https://api.x");
  const logger = mockLoggerProvider();
  const sut = new UnsubscribeEmailRecipientUseCase(
    links,
    world.campaigns,
    world.suppressions,
    logger,
  );
  const recipients = [...world.campaigns.recipients.values()];
  const tokenOf = (id: string) => links.urlFor(id).split("/").at(-1) as string;
  return { ...world, sut, logger, ana, bia, campaign, recipients, tokenOf };
};

describe("UnsubscribeEmailRecipientUseCase", () => {
  it("finds who a link is of, changing nothing (a GET, a mail scanner)", async () => {
    const { sut, recipients, tokenOf, suppressions } = await setup();
    const [first] = recipients;
    expect(await sut.find(tokenOf(first!.id))).toEqual({
      recipientId: first!.id,
      fromName: "Cuidda",
    });
    expect(first!.unsubscribedAt).toBeNull();
    expect(suppressions.rows.size).toBe(0);
  });

  it("suppresses the address the e-mail went to for the whole account, and stamps the recipient", async () => {
    const { sut, recipients, tokenOf, audience, suppressions, logger } =
      await setup();
    const [first, second] = recipients;

    expect(await sut.execute(tokenOf(first!.id), NOW)).toEqual({
      recipientId: first!.id,
      fromName: "Cuidda",
    });

    expect(first!.unsubscribedAt).toEqual(NOW);
    expect(second!.unsubscribedAt).toBeNull();
    expect([...suppressions.rows.values()]).toEqual([
      expect.objectContaining({
        accountId: ACCOUNT,
        email: first!.email.toLowerCase(),
        reason: "unsubscribed",
        sourceRecipientId: first!.id,
      }),
    ]);
    // The audience reads it: the contact, and any other holding the
    // address later (a contact deleted and created again).
    const flags = await audience.find(
      ACCOUNT,
      { contactIds: [first!.contactId, second!.contactId] },
      2,
    );
    expect(flags.map((c) => c.emailUnsubscribed)).toEqual([true, false]);
    const [again] = audience.add(1, { email: first!.email.toUpperCase() });
    expect(
      (await audience.find(ACCOUNT, { contactIds: [again!.id] }, 1))[0]
        ?.emailUnsubscribed,
    ).toBe(true);
    // A second click answers the same, the first time stays.
    await sut.execute(tokenOf(first!.id), new Date());
    expect(first!.unsubscribedAt).toEqual(NOW);
    expect(suppressions.rows.size).toBe(1);
    // Ids only in the log.
    const logged = JSON.stringify(logger.info.mock.calls);
    expect(logged).toContain(first!.id);
    expect(logged).not.toContain("@x.com");
  });

  it("refuses a token it did not sign", async () => {
    const { sut, recipients, suppressions } = await setup();
    const [first] = recipients;
    expect(await sut.execute(`v1.${first!.id}.${"A".repeat(43)}`)).toBeNull();
    expect(await sut.find("nonsense")).toBeNull();
    expect(suppressions.rows.size).toBe(0);
  });

  it("answers the same success for a signed link whose recipient is gone", async () => {
    const { sut, recipients, tokenOf, campaigns, suppressions } = await setup();
    const [first] = recipients;
    const token = tokenOf(first!.id);
    campaigns.recipients.delete(first!.id);
    expect(await sut.find(token)).toEqual({
      recipientId: first!.id,
      fromName: null,
    });
    expect(await sut.execute(token)).toEqual({
      recipientId: first!.id,
      fromName: null,
    });
    expect(suppressions.rows.size).toBe(0);
  });
});
