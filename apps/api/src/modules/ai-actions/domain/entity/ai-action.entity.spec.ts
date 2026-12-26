import {
  actionExpiry,
  AiAction,
  type AiActionProps,
  newActionCode,
} from "./ai-action.entity";

const props = (overrides: Partial<AiActionProps> = {}): AiActionProps => ({
  id: "action-1",
  accountId: "account-1",
  agent: { id: "agent-1", key: "sdr-bot", name: "SDR Bot", color: 2 },
  tokenId: "token-1",
  kind: "send_message",
  mode: "direct",
  status: "executed",
  title: "Enviar mensagem",
  summary: null,
  reason: null,
  args: { secret: "x" },
  chatId: "chat-1",
  dealId: null,
  contactId: null,
  campaignId: null,
  pipelineId: null,
  targetType: "chat",
  targetLabel: "Ana",
  body: { version: 1, blocks: [{ type: "text", text: "Olá" }] },
  result: { id: "m" },
  error: null,
  decidedVia: null,
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  expiresAt: new Date("2026-12-04T10:00:00.000Z"),
  code: "AB23",
  workId: null,
  createdAt: new Date("2026-12-01T10:00:00.000Z"),
  ...overrides,
});

describe("AiAction", () => {
  it("the line never carries the arguments, the result or the token", () => {
    const line = new AiAction(props()).toJSON();

    expect(line).toMatchObject({
      id: "action-1",
      target: { type: "chat", label: "Ana" },
      createdAt: "2026-12-01T10:00:00.000Z",
      decidedAt: null,
    });
    expect(JSON.stringify(line)).not.toMatch(/secret|token-1|accountId/u);
  });

  it("has no target without both its type and its label", () => {
    expect(
      new AiAction(props({ targetLabel: null })).toJSON().target,
    ).toBeNull();
  });

  it("the detail adds the body and the events in ISO", () => {
    const detail = new AiAction(props()).toDetailJSON([
      {
        id: "e1",
        type: "requested",
        detail: null,
        by: null,
        createdAt: new Date("2026-12-01T10:00:00.000Z"),
      },
    ]);

    expect(detail.body?.blocks).toHaveLength(1);
    expect(detail.approvalEffect).toBeNull();
    expect(detail.events).toEqual([
      {
        id: "e1",
        type: "requested",
        detail: null,
        by: null,
        createdAt: "2026-12-01T10:00:00.000Z",
      },
    ]);
  });

  it("says what a yes does only while it waits for one", () => {
    const effect = "A mensagem é enviada no chat.";
    expect(
      new AiAction(props({ status: "pending" })).toDetailJSON([], effect)
        .approvalEffect,
    ).toBe(effect);
    expect(
      new AiAction(props({ status: "approved" })).toDetailJSON([], effect)
        .approvalEffect,
    ).toBeNull();
  });

  it("tells until when it waits only while it does", () => {
    expect(new AiAction(props({ status: "pending" })).toJSON().expiresAt).toBe(
      "2026-12-04T10:00:00.000Z",
    );
    expect(new AiAction(props()).toJSON().expiresAt).toBeNull();
  });

  it.each([
    ["pending", "2026-12-04T09:59:59.999Z", false],
    ["pending", "2026-12-04T10:00:00.000Z", true],
    ["expired", "2026-12-01T10:00:00.000Z", true],
    ["approved", "2026-12-05T10:00:00.000Z", false],
    ["handoff_open", "2026-12-05T10:00:00.000Z", false],
  ] as const)("%s at %s, expired: %s", (status, at, expired) => {
    expect(new AiAction(props({ status })).isExpired(new Date(at))).toBe(
      expired,
    );
  });
});

it("a request is valid for 72 hours", () => {
  expect(actionExpiry(new Date("2026-12-01T10:00:00.000Z"))).toEqual(
    new Date("2026-12-04T10:00:00.000Z"),
  );
});

describe("newActionCode", () => {
  it("has four characters that do not read as another", () => {
    expect(newActionCode()).toMatch(/^[A-HJ-NP-Z2-9]{4}$/u);
    expect(newActionCode(() => 0)).toBe("AAAA");
    expect(newActionCode((max) => max - 1)).toBe("9999");
  });
});
