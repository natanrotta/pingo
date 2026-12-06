import {
  ACCOUNT,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { PreviewEmailAudienceUseCase } from "./preview-email-audience.use-case";

const setup = () => {
  const world = emailCampaignWorld();
  const sut = new PreviewEmailAudienceUseCase(
    world.campaigns,
    world.connections,
    world.audience,
  );
  return { ...world, sut };
};

describe("PreviewEmailAudienceUseCase", () => {
  it("says who is reached, who is left out and why, and the days", async () => {
    const { sut, audience, campaign } = setup();
    const [a, b] = audience.add(150);
    audience.add(5, { email: null });
    audience.add(3, { emailUnsubscribed: true });
    const test = await campaign({
      abTest: { name: "T" },
      contactIds: [a!.id, b!.id],
    });
    expect(
      await sut.execute(ACCOUNT, {
        audience: { kind: "filter", tagMatch: "any" },
        abTestId: test.abTest!.id,
      }),
    ).toEqual({
      matched: 158,
      withoutEmail: 5,
      unsubscribed: 3,
      inOtherVariation: 2,
      recipients: 148,
      estimatedDays: 2,
    });
  });

  it("leaves the campaign being edited out of the conflicts", async () => {
    const { sut, audience, campaign } = setup();
    const [a] = audience.add(1);
    const test = await campaign({ abTest: { name: "T" }, contactIds: [a!.id] });
    const preview = await sut.execute(ACCOUNT, {
      audience: { kind: "contacts", contactIds: [a!.id] },
      abTestId: test.abTest!.id,
      campaignId: test.id,
    });
    expect(preview).toMatchObject({ inOtherVariation: 0, recipients: 1 });
  });

  it("404 for a test the account does not have", async () => {
    const { sut } = setup();
    await expect(
      sut.execute(ACCOUNT, {
        audience: { kind: "filter", tagMatch: "any" },
        abTestId: "0b6b3c38-0d68-4ab4-a6a4-8a0b6c4b9e57",
      }),
    ).rejects.toMatchObject({ code: "EMAIL_AB_TEST_NOT_FOUND" });
  });

  it("has no estimate without a connection", async () => {
    const { sut, audience, connections } = setup();
    audience.add(1);
    await connections.delete(ACCOUNT);
    const preview = await sut.execute(ACCOUNT, {
      audience: { kind: "filter", tagMatch: "any" },
    });
    expect(preview.estimatedDays).toBeNull();
  });
});
