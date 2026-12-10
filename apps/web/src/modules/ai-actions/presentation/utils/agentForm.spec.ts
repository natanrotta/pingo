import { describe, expect, it } from "vitest";
import { AI_ACTION_KINDS, DEFAULT_AGENT_POLICY } from "@pingo/shared-types";
import { makeAgent } from "@/test/factories";
import {
  agentToForm,
  agentValidators,
  buildCreateAgentInput,
  buildUpdateAgentInput,
  INITIAL_AGENT_FORM,
  policyGroups,
  policySummary,
  type AgentForm,
} from "./agentForm";

const form = (overrides: Partial<AgentForm> = {}): AgentForm => ({
  ...INITIAL_AGENT_FORM,
  ...overrides,
});

describe("agentForm", () => {
  it("needs a name and takes only an https webhook", () => {
    expect(agentValidators.name!(" ", form())).toBe("required");
    expect(agentValidators.responseWebhookUrl!("", form())).toBeNull();
    expect(
      agentValidators.responseWebhookUrl!("http://a.example/hook", form()),
    ).toBe("invalid");
    expect(
      agentValidators.responseWebhookUrl!("https://a.example/hook", form()),
    ).toBeNull();
  });

  it("builds the body of a new agent, with no webhook as null", () => {
    expect(buildCreateAgentInput(form({ name: " SDR ", color: 3 }))).toEqual({
      name: "SDR",
      color: 3,
      active: true,
      policy: DEFAULT_AGENT_POLICY,
      responseWebhookUrl: null,
    });
  });

  it("sends only what changed on an update", () => {
    const agent = makeAgent({ responseWebhookUrl: "https://a.example/hook" });
    expect(buildUpdateAgentInput(agent, agentToForm(agent))).toEqual({});

    expect(
      buildUpdateAgentInput(agent, {
        ...agentToForm(agent),
        active: false,
        policy: { ...agent.policy, send_message: "blocked" },
        responseWebhookUrl: " ",
      }),
    ).toEqual({
      active: false,
      policy: { send_message: "blocked" },
      responseWebhookUrl: null,
    });
  });

  it("counts what waits for an approval and what is refused", () => {
    const allDirect = Object.fromEntries(
      AI_ACTION_KINDS.map(({ key }) => [key, "direct"]),
    ) as typeof DEFAULT_AGENT_POLICY;
    expect(policySummary(allDirect)).toEqual({ approval: 0, blocked: 0 });
    expect(
      policySummary({
        ...allDirect,
        send_campaign: "approval",
        webhooks: "blocked",
      }),
    ).toEqual({ approval: 1, blocked: 1 });
  });

  it("groups the catalog and searches without accents", () => {
    const textOf = (kind: string) => ({
      label: kind === "send_message" ? "Responder no chat" : kind,
      description: kind === "react" ? "Reação a uma mensagem" : "",
    });
    const all = policyGroups("", textOf);
    expect(all.map(({ group }) => group)).toEqual([
      "conversations",
      "contacts",
      "deals",
      "email",
      "channels",
    ]);
    expect(all.flatMap(({ rows }) => rows)).toHaveLength(
      AI_ACTION_KINDS.length,
    );

    const found = policyGroups("reacao", textOf);
    expect(found).toHaveLength(1);
    expect(found[0]?.rows.map(({ kind }) => kind.key)).toEqual(["react"]);
  });
});
