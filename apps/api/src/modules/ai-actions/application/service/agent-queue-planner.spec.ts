import { makeAgent } from "@modules/ai-actions/test/agent.factory";
import {
  mockAgentWorksRepository,
  queueState,
  waitingWork,
} from "@modules/ai-actions/test/mock-agent-works.repository";
import { mockAppConfig } from "@test/mocks";
import { AgentQueuePlanner } from "./agent-queue-planner";

const setup = () => {
  const works = mockAgentWorksRepository();
  const sut = new AgentQueuePlanner(
    works,
    mockAppConfig({ AGENT_QUEUE_PARALLEL: 1, AGENT_QUEUE_BRAKE_PER_HOUR: 2 }),
  );
  return { works, sut };
};
const agent = makeAgent();
const queue = { accountId: agent.accountId, agentId: agent.id };

describe("AgentQueuePlanner", () => {
  it("gives what fits, and holds nothing", async () => {
    const { works, sut } = setup();
    works.state.mockResolvedValue(
      queueState([waitingWork("a"), waitingWork("b")]),
    );
    expect((await sut.plan(agent))?.give.map(({ id }) => id)).toEqual(["a"]);
    expect(works.hold).not.toHaveBeenCalled();
  });

  it("sees only what the modules of who asks read, and says which", async () => {
    const { works, sut } = setup();
    works.state.mockResolvedValue(queueState([], { modules: ["PIPELINE"] }));
    expect((await sut.plan(agent, ["PIPELINE"]))?.modules).toEqual([
      "PIPELINE",
    ]);
    expect(works.state).toHaveBeenCalledExactlyOnceWith(
      queue,
      expect.any(Date),
      ["PIPELINE"],
    );
  });

  it("holds what the brake stops", async () => {
    const { works, sut } = setup();
    const work = waitingWork("a");
    const { subject, eventTypes } = work;
    works.state.mockResolvedValue(
      queueState([work], {
        given: [
          { subject, eventTypes, at: new Date() },
          { subject, eventTypes, at: new Date() },
        ],
      }),
    );
    const plan = await sut.plan(agent);
    expect(plan?.give).toEqual([]);
    expect(works.hold).toHaveBeenCalledExactlyOnceWith(queue, plan?.hold);
  });

  it("has no plan for an agent that takes nothing", async () => {
    expect(await setup().sut.plan(agent)).toBeNull();
  });
});
