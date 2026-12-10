import {
  DeviceArgsSchema,
  DevicesUpdateWebhooksArgsSchema,
  EmailCampaignArgsSchema,
  EmailCampaignsCreateArgsSchema,
  EmailCampaignsGetArgsSchema,
  EmailCampaignsListArgsSchema,
  EmailCampaignsScheduleArgsSchema,
  EmailTemplateArgsSchema,
  EmailTemplatesCreateArgsSchema,
  EmailTemplatesUpdateArgsSchema,
  NoArgsSchema,
  TemplatesListArgsSchema,
  TemplatesSyncArgsSchema,
} from "./mcp-channels-tool.dto";

const id = "3f1c2f0e-0000-4000-8000-000000000001";

describe("MCP e-mail and channels tool arguments", () => {
  it("a campaign is created as a draft only: no action, no schedule", () => {
    const draft = {
      name: " Black Friday ",
      templateId: id,
      audience: { kind: "contacts", contactIds: [id, id] },
    };
    expect(EmailCampaignsCreateArgsSchema.parse(draft)).toEqual({
      name: "Black Friday",
      templateId: id,
      audience: { kind: "contacts", contactIds: [id] },
    });
    for (const extra of [{ action: "start" }, { scheduledAt: "2027-01-01" }]) {
      expect(
        EmailCampaignsCreateArgsSchema.safeParse({ ...draft, ...extra })
          .success,
      ).toBe(false);
    }
    expect(
      EmailCampaignsCreateArgsSchema.safeParse({
        ...draft,
        audience: { kind: "filter", tagIds: ["not-an-id"] },
      }).success,
    ).toBe(false);
  });

  it("a schedule is an instant with its offset", () => {
    expect(
      EmailCampaignsScheduleArgsSchema.parse({
        campaignId: id,
        scheduledAt: "2027-01-10T09:00:00-03:00",
      }).scheduledAt,
    ).toEqual(new Date("2027-01-10T12:00:00Z"));
    for (const scheduledAt of ["2027-01-10", "2027-01-10T09:00:00", 5]) {
      expect(
        EmailCampaignsScheduleArgsSchema.safeParse({
          campaignId: id,
          scheduledAt,
        }).success,
      ).toBe(false);
    }
  });

  it("ids are uuids and nothing else is taken", () => {
    for (const [schema, key] of [
      [EmailCampaignArgsSchema, "campaignId"],
      [EmailTemplateArgsSchema, "templateId"],
      [DeviceArgsSchema, "deviceId"],
    ] as const) {
      expect(schema.safeParse({ [key]: id }).success).toBe(true);
      expect(schema.safeParse({ [key]: "1" }).success).toBe(false);
      expect(schema.safeParse({ [key]: id, other: 1 }).success).toBe(false);
      expect(schema.safeParse({}).success).toBe(false);
    }
    expect(NoArgsSchema.safeParse({ any: 1 }).success).toBe(false);
  });

  it("the reads take the dashboard's own filters", () => {
    expect(EmailCampaignsListArgsSchema.parse({ status: "SENDING" })).toEqual({
      status: "SENDING",
    });
    expect(
      EmailCampaignsListArgsSchema.safeParse({ status: "SENT" }).success,
    ).toBe(false);
    expect(EmailCampaignsGetArgsSchema.parse({ campaignId: id })).toEqual({
      campaignId: id,
    });
    expect(
      EmailCampaignsGetArgsSchema.parse({
        campaignId: id,
        recipients: { engaged: "opened" },
      }).recipients,
    ).toEqual({ engaged: "opened", limit: 50 });
    expect(
      EmailCampaignsGetArgsSchema.safeParse({
        campaignId: id,
        recipients: { limit: 101 },
      }).success,
    ).toBe(false);
    for (const schema of [TemplatesListArgsSchema, TemplatesSyncArgsSchema]) {
      expect(schema.parse({})).toEqual({});
      expect(schema.parse({ deviceId: id })).toEqual({ deviceId: id });
      expect(schema.safeParse({ deviceId: "1" }).success).toBe(false);
    }
  });

  it("a template takes a one-line subject, and an update needs a change", () => {
    const template = { name: "Convite", subject: "Oi", html: "<p>Oi</p>" };
    expect(EmailTemplatesCreateArgsSchema.parse(template)).toEqual(template);
    expect(
      EmailTemplatesCreateArgsSchema.safeParse({
        ...template,
        subject: "Oi\nBcc: x@x.com",
      }).success,
    ).toBe(false);
    expect(
      EmailTemplatesUpdateArgsSchema.parse({ templateId: id, subject: "Olá" }),
    ).toEqual({ templateId: id, subject: "Olá" });
    expect(
      EmailTemplatesUpdateArgsSchema.safeParse({ templateId: id }).success,
    ).toBe(false);
    expect(
      EmailTemplatesUpdateArgsSchema.safeParse({ subject: "Olá" }).success,
    ).toBe(false);
    expect(
      EmailTemplatesUpdateArgsSchema.safeParse({
        templateId: id,
        subject: "Olá",
        apiKey: "ms_x",
      }).success,
    ).toBe(false);
  });

  it("webhook URLs pass the dashboard's checks, and no secret is taken", () => {
    expect(
      DevicesUpdateWebhooksArgsSchema.parse({
        deviceId: id,
        onReceive: "https://hooks.example.com/in",
        onSend: null,
        waiting: { maxChats: 5 },
      }),
    ).toEqual({
      deviceId: id,
      onReceive: "https://hooks.example.com/in",
      onSend: null,
      waiting: { maxChats: 5 },
    });
    for (const onReceive of [
      "http://hooks.example.com/in",
      "https://hooks.example.com:22/in",
      "not a url",
    ]) {
      expect(
        DevicesUpdateWebhooksArgsSchema.safeParse({ deviceId: id, onReceive })
          .success,
      ).toBe(false);
    }
    for (const extra of [
      { onReceiveSecret: `whsec_${"A".repeat(32)}` },
      { onWaitingSecret: null },
      { webhookSecret: "x" },
    ]) {
      expect(
        DevicesUpdateWebhooksArgsSchema.safeParse({
          deviceId: id,
          onReceive: null,
          ...extra,
        }).success,
      ).toBe(false);
    }
    for (const nothing of [{}, { waiting: {} }]) {
      expect(
        DevicesUpdateWebhooksArgsSchema.safeParse({ deviceId: id, ...nothing })
          .success,
      ).toBe(false);
    }
  });
});
