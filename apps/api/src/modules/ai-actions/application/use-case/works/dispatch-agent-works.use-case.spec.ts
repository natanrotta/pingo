import type { AgentQueuePlanner } from "@modules/ai-actions/application/service/agent-queue-planner";
import type { AgentWorkMessages } from "@modules/ai-actions/application/service/agent-work-messages";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import {
  mockAgentWorksRepository,
  queuePlan,
  waitingWork,
} from "@modules/ai-actions/test/mock-agent-works.repository";
import { DispatchAgentWorksUseCase } from "./dispatch-agent-works.use-case";

const LATER = new Date("2026-12-25T12:01:00Z");

const setup = (url: string | null = "https://agent.example.com/hook") => {
  const agents = new InMemoryAgentsRepository();
  const agent = agents.seed({ responseWebhookUrl: url });
  const works = mockAgentWorksRepository();
  const line = { deliver: vi.fn(async () => undefined) };
  const plan = vi.fn<AgentQueuePlanner["plan"]>().mockResolvedValue(null);
  const body = { eventId: "w" };
  const sut = new DispatchAgentWorksUseCase(
    agents,
    works,
    line,
    { plan } as unknown as AgentQueuePlanner,
    { of: vi.fn(async () => body) } as unknown as AgentWorkMessages,
  );
  const queue = { accountId: agent.accountId, agentId: agent.id };
  return { sut, works, line, plan, queue, body };
};

describe("DispatchAgentWorksUseCase", () => {
  it("sends each work, then asks for its line, and says when to look again", async () => {
    const { sut, works, line, plan, queue, body } = setup();
    const work = waitingWork("a");
    plan.mockResolvedValue(queuePlan([work], { nextAt: LATER }));
    expect(await sut.execute(queue)).toEqual(LATER);
    expect(works.send).toHaveBeenCalledExactlyOnceWith(queue, work, body);
    expect(line.deliver).toHaveBeenCalledExactlyOnceWith(
      queue,
      "deal:deal-of-a",
    );
    expect(works.send.mock.invocationCallOrder[0]).toBeLessThan(
      line.deliver.mock.invocationCallOrder[0]!,
    );
  });

  it("reads again a work that got an event after it was read", async () => {
    const { sut, works, line, plan, queue } = setup();
    const now = waitingWork("a", { eventCount: 2 });
    plan
      .mockResolvedValueOnce(queuePlan([waitingWork("a")]))
      .mockResolvedValueOnce(queuePlan([now]));
    works.send.mockResolvedValueOnce(false);
    expect(await sut.execute(queue)).toBeNull();
    expect(works.send).toHaveBeenLastCalledWith(queue, now, expect.anything());
    expect(line.deliver).toHaveBeenCalledTimes(1);
  });

  it("gives its turn to others when the work keeps changing", async () => {
    vi.useFakeTimers({ now: LATER });
    const { sut, works, plan, queue } = setup();
    plan.mockResolvedValue(queuePlan([waitingWork("a")]));
    works.send.mockResolvedValue(false);
    expect(await sut.execute(queue)).toEqual(new Date(LATER.getTime() + 1000));
    vi.useRealTimers();
  });

  it("leaves the queue as it is with no URL, no agent, or nothing to take", async () => {
    const silent = setup(null);
    expect(await silent.sut.execute(silent.queue)).toBeNull();
    expect(silent.plan).not.toHaveBeenCalled();
    const { sut, works, queue } = setup();
    expect(await sut.execute({ ...queue, accountId: "other" })).toBeNull();
    expect(await sut.execute(queue)).toBeNull();
    expect(works.send).not.toHaveBeenCalled();
  });
});
