import {
  seedRequest,
  setupAgents,
  who,
} from "@modules/ai-actions/test/agents-harness";
import { CancelAgentRequestsUseCase } from "@modules/ai-actions/application/use-case/actions";
import { mockLoggerProvider } from "@test/mocks";

const setup = () => {
  const { actions } = setupAgents();
  const sut = new CancelAgentRequestsUseCase(actions, mockLoggerProvider());
  const statuses = () => actions.rows.map(({ status }) => status);
  return { actions, sut, statuses };
};

describe("CancelAgentRequestsUseCase", () => {
  it("cancels every request of the agent that waits, by who turned it off", async () => {
    const { actions, sut, statuses } = setup();
    for (let index = 0; index < 101; index++) {
      await seedRequest(actions, "agent-1");
    }
    await sut.execute({ ...who, agentId: "agent-1" });
    expect(new Set(statuses())).toEqual(new Set(["cancelled"]));
    expect(actions.logged.at(-1)).toMatchObject({
      type: "action.decided",
      payload: { outcome: "cancelled" },
      origin: { actor: { type: "user", userId: "u" }, source: "dashboard" },
    });
  });

  it("leaves its handoffs, its answered requests and the other agents' alone", async () => {
    const { actions, sut, statuses } = setup();
    await seedRequest(actions, "agent-1", "handoff_open");
    await seedRequest(actions, "agent-1");
    actions.rows[1]!.status = "approved";
    await seedRequest(actions, "agent-2");
    await sut.execute({ ...who, agentId: "agent-1" });
    expect(statuses()).toEqual(["handoff_open", "approved", "pending"]);
  });
});
