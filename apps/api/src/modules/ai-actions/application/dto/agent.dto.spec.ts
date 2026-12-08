import { CreateAgentDTOSchema, UpdateAgentDTOSchema } from "./agent.dto";

describe("CreateAgentDTOSchema", () => {
  it("fills what a new agent starts with", () => {
    expect(CreateAgentDTOSchema.parse({ name: " SDR Bot ", color: 2 })).toEqual(
      {
        name: "SDR Bot",
        color: 2,
        active: true,
        policy: {},
        responseWebhookUrl: null,
      },
    );
  });

  it.each<Record<string, unknown>>([
    { name: "" },
    { name: "a".repeat(61) },
    { color: 9 },
    { color: -1 },
    { color: 1.5 },
    { policy: { fly_to_the_moon: "direct" } },
    { policy: { send_message: "sometimes" } },
    { responseWebhookUrl: "http://bot.example.com/hook" },
    { responseWebhookUrl: "https://bot.example.com:22/hook" },
    { key: "sdr-bot" },
  ])("refuses %j", (change) => {
    expect(
      CreateAgentDTOSchema.safeParse({ name: "SDR Bot", color: 0, ...change })
        .success,
    ).toBe(false);
  });
});

describe("UpdateAgentDTOSchema", () => {
  it("takes only what is sent, and null clears the webhook", () => {
    expect(
      UpdateAgentDTOSchema.parse({
        policy: { send_campaign: "blocked" },
        responseWebhookUrl: null,
      }),
    ).toEqual({
      policy: { send_campaign: "blocked" },
      responseWebhookUrl: null,
    });
  });

  it("refuses an empty change and an unknown field", () => {
    expect(UpdateAgentDTOSchema.safeParse({}).success).toBe(false);
    expect(UpdateAgentDTOSchema.safeParse({ source: "mcp" }).success).toBe(
      false,
    );
  });
});
