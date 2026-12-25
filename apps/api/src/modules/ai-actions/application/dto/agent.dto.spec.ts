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
    { hears: { "action.requested": true } },
    { hears: { "deal.won": "yes" } },
    { reach: { unassigned: true } },
    { reach: { unassigned: true, pipelineIds: ["p1"], deviceIds: [] } },
    { queuePaused: true },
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

  it("takes what it hears, whose, and the state of its queue", () => {
    const pipeline = "2f0c9f4e-7a0f-4b57-9b3c-1c1d6c7f8a90";
    expect(
      UpdateAgentDTOSchema.parse({
        hears: { "deal.assigned": true },
        reach: {
          unassigned: true,
          pipelineIds: [pipeline, pipeline],
          deviceIds: [],
        },
        queuePaused: false,
        confirmsDone: true,
      }),
    ).toEqual({
      hears: { "deal.assigned": true },
      reach: { unassigned: true, pipelineIds: [pipeline], deviceIds: [] },
      queuePaused: false,
      confirmsDone: true,
    });
  });

  it("refuses an empty change and an unknown field", () => {
    expect(UpdateAgentDTOSchema.safeParse({}).success).toBe(false);
    expect(UpdateAgentDTOSchema.safeParse({ source: "mcp" }).success).toBe(
      false,
    );
  });
});
