import {
  Agent,
  type AgentProps,
} from "@modules/ai-actions/domain/entity/agent.entity";

export const makeAgent = (overrides: Partial<AgentProps> = {}): Agent =>
  new Agent({
    id: "agent-1",
    accountId: "account-1",
    key: "sdr-bot",
    name: "SDR Bot",
    color: 0,
    active: true,
    source: "dashboard",
    policy: {},
    responseWebhookUrl: null,
    createdAt: new Date("2026-12-01T10:00:00.000Z"),
    deletedAt: null,
    ...overrides,
  });
