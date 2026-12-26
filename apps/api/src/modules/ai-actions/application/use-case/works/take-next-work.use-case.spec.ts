import type { AgentQueuePlanner } from "@modules/ai-actions/application/service/agent-queue-planner";
import type { AgentWorkMessages } from "@modules/ai-actions/application/service/agent-work-messages";
import { makeAgent } from "@modules/ai-actions/test/agent.factory";
import {
  mockAgentWorksRepository,
  queuePlan,
  waitingWork,
} from "@modules/ai-actions/test/mock-agent-works.repository";
import { RESERVED_MS, TakeNextWorkUseCase } from "./take-next-work.use-case";

const NOW = new Date("2026-12-25T12:00:00Z");
const RESERVED = new Date(NOW.getTime() + RESERVED_MS);
const agent = makeAgent();
const queue = { accountId: agent.accountId, agentId: agent.id };

const setup = () => {
  const works = mockAgentWorksRepository();
  const plan = vi.fn<AgentQueuePlanner["plan"]>();
  const of = vi.fn(
    async (_: unknown, { id }: { id: string }, _modules: unknown) => ({ id }),
  );
  const sut = new TakeNextWorkUseCase(
    works,
    { plan } as unknown as AgentQueuePlanner,
    { of } as unknown as AgentWorkMessages,
  );
  return { sut, works, plan, of };
};

describe("TakeNextWorkUseCase", () => {
  beforeEach(() => void vi.useFakeTimers({ now: NOW }));
  afterEach(() => vi.useRealTimers());

  it("gives the first one, for ten minutes, after what expired came back", async () => {
    const { sut, works, plan } = setup();
    const first = waitingWork("a");
    plan.mockResolvedValue(queuePlan([first, waitingWork("b")]));
    expect(await sut.execute(agent)).toEqual({
      work: { id: "a" },
      reservedUntil: RESERVED,
    });
    expect(works.take).toHaveBeenCalledExactlyOnceWith(queue, first, RESERVED);
    expect(works.expire).toHaveBeenCalledExactlyOnceWith(NOW, queue);
    expect(works.expire.mock.invocationCallOrder[0]).toBeLessThan(
      plan.mock.invocationCallOrder[0]!,
    );
  });

  it("shows only what the modules of the connection read", async () => {
    const { sut, plan, of } = setup();
    const work = waitingWork("a");
    plan.mockResolvedValue(queuePlan([work], { modules: ["PIPELINE"] }));
    await sut.execute(agent, ["PIPELINE"]);
    expect(plan).toHaveBeenCalledExactlyOnceWith(agent, ["PIPELINE"]);
    expect(of).toHaveBeenCalledExactlyOnceWith(queue, work, ["PIPELINE"]);
  });

  it("two calls at once never get the same work", async () => {
    const { sut, works, plan } = setup();
    plan
      .mockResolvedValueOnce(queuePlan([waitingWork("a")]))
      .mockResolvedValueOnce(queuePlan([waitingWork("b")]));
    works.take.mockResolvedValueOnce(false);
    expect(await sut.execute(agent)).toMatchObject({ work: { id: "b" } });
  });

  it("tells an empty queue from one that is paused", async () => {
    const { sut, plan } = setup();
    plan.mockResolvedValueOnce(queuePlan([], { nextAt: RESERVED }));
    expect(await sut.execute(agent)).toEqual({
      work: null,
      isPaused: false,
      nextAt: RESERVED,
    });
    plan.mockResolvedValueOnce(null);
    expect(await sut.execute(agent)).toEqual({
      work: null,
      isPaused: true,
      nextAt: null,
    });
  });
});
