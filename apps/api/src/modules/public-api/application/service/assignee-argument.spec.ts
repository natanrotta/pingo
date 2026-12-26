import { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import { assigneeFilterOf } from "./assignee-argument";

describe("assigneeFilterOf", () => {
  const agent: Agent = new InMemoryAgentsRepository().seed({ id: "agent-1" });

  it("is the agent of the connection with me", () => {
    expect(assigneeFilterOf("me", agent)).toEqual({ agentId: "agent-1" });
  });

  it("refuses me where the connection names no agent", () => {
    expect(() => assigneeFilterOf("me", null)).toThrow(
      expect.objectContaining({ code: "AGENT_REQUIRED" }),
    );
  });

  it.each(["user", "none", { agentId: "agent-2" }, undefined] as const)(
    "keeps %j",
    (assignee) => {
      expect(assigneeFilterOf(assignee, null)).toEqual(assignee);
    },
  );
});
