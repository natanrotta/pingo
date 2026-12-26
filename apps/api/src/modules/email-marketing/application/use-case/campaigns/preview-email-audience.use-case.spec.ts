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
    world.templates,
  );
  return { ...world, sut };
};

describe("PreviewEmailAudienceUseCase", () => {
  it("says who is reached, who is left out and why, and the days", async () => {
    const { sut, audience } = setup();
    audience.add(150);
    audience.add(5, { email: null });
    audience.add(3, { emailUnsubscribed: true });
    expect(
      await sut.execute(ACCOUNT, {
        audience: { kind: "filter", tagMatch: "any" },
      }),
    ).toEqual({
      matched: 158,
      withoutEmail: 5,
      unsubscribed: 3,
      recipients: 150,
      estimatedDays: 2,
      missingVariables: [],
    });
  });

  it("reaches who was, or was not, in other campaigns", async () => {
    const { sut, audience } = setup();
    const [a, b, c] = audience.add(3);
    audience.participations.push(
      { campaignId: "c1", contactId: a!.id },
      { campaignId: "c1", contactId: b!.id },
      { campaignId: "c2", contactId: b!.id },
    );
    const reached = async (campaigns: {
      participated?: string[];
      notParticipated?: string[];
    }) =>
      (
        await sut.execute(ACCOUNT, {
          audience: { kind: "filter", tagMatch: "any", campaigns },
        })
      ).recipients;
    expect(await reached({ participated: ["c1"] })).toBe(2);
    expect(
      await reached({ participated: ["c1"], notParticipated: ["c2"] }),
    ).toBe(1);
    expect(await reached({ notParticipated: ["c1"] })).toBe(1);
    expect(c).toBeDefined();
  });

  it("says who of them has nothing for a variable of the template", async () => {
    const { sut, audience, templates } = setup();
    audience.add(1, { name: "Ana Souza", phone: "+5511999990000" });
    audience.add(2, { name: "" });
    // Left out of the campaign, so out of the count.
    audience.add(1, { name: "", email: null });
    audience.add(1, { name: "", emailUnsubscribed: true });
    const template = templates.seed({
      accountId: ACCOUNT,
      subject: 'Oi, {{contato.primeiro_nome | "cliente"}}',
      html: "<p>{{contato.email}} {{contato.telefone}}</p>",
    });
    const preview = (accountId: string) =>
      sut.execute(accountId, {
        audience: { kind: "filter", tagMatch: "any" },
        templateId: template.id,
      });
    expect((await preview(ACCOUNT)).missingVariables).toEqual([
      { variable: "contato.primeiro_nome", count: 2, hasFallback: true },
      { variable: "contato.telefone", count: 2, hasFallback: false },
    ]);
    await expect(preview("other")).rejects.toMatchObject({ statusCode: 404 });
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
