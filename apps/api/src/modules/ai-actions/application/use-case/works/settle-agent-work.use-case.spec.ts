import type { AgentQueueNotifier } from "@modules/ai-actions/application/service/agent-queue-notifier";
import type { AgentProps } from "@modules/ai-actions/domain/entity/agent.entity";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import {
  mockAgentQueueJobs,
  mockAgentWorksRepository,
} from "@modules/ai-actions/test/mock-agent-works.repository";
import {
  ANSWER_MS,
  SettleAgentWorkUseCase,
} from "./settle-agent-work.use-case";

const NOW = new Date("2026-12-25T12:00:00Z");

const setup = (overrides: Partial<AgentProps> = {}) => {
  const agents = new InMemoryAgentsRepository();
  const agent = agents.seed(overrides);
  const works = mockAgentWorksRepository();
  works.settle.mockImplementation(
    async ({ accountId, agentId }, _id, outcome, _attempts, policy) => {
      if (outcome.state === "failed")
        return (await agents.recordDead(accountId, agentId, policy)) ?? true;
      if (outcome.state !== "queued")
        await agents.recordAccepted(accountId, agentId);
      return true;
    },
  );
  const jobs = mockAgentQueueJobs();
  const paused = vi.fn(async () => undefined);
  const sut = new SettleAgentWorkUseCase(agents, works, jobs, {
    paused,
  } as unknown as AgentQueueNotifier);
  const queue = { accountId: agent.accountId, agentId: agent.id };
  const settle = (failure: { error: string; statusCode?: number } | null) =>
    sut.execute({
      ...queue,
      workId: "w",
      cycle: 1,
      dispatchId: "dispatch",
      attempts: 2,
      failure: failure && { statusCode: null, ...failure },
    });
  return { agents, agent, works, jobs, paused, queue, settle };
};

describe("SettleAgentWorkUseCase", () => {
  beforeEach(() => void vi.useFakeTimers({ now: NOW }));
  afterEach(() => vi.useRealTimers());

  it("accepted is done, and the next one of the subject may go", async () => {
    const { works, jobs, queue, settle } = setup();
    await settle(null);
    expect(works.settle).toHaveBeenCalledExactlyOnceWith(
      queue,
      "w",
      { state: "done" },
      2,
      { cycle: 1, dispatchId: "dispatch", gone: false, max: 20 },
    );
    expect(jobs.dispatch).toHaveBeenCalledExactlyOnceWith(queue);
  });

  it("one that confirms keeps it for half an hour", async () => {
    const { works, queue, settle } = setup({ confirmsDone: true });
    await settle(null);
    expect(works.settle).toHaveBeenCalledWith(
      queue,
      "w",
      { state: "delivered", expiresAt: new Date(NOW.getTime() + ANSWER_MS) },
      2,
      { cycle: 1, dispatchId: "dispatch", gone: false, max: 20 },
    );
  });

  it("with no URL any more it waits for the agent, and is not a failure", async () => {
    const { agents, agent, works, queue, settle } = setup();
    await settle({ error: "no_url" });
    expect(works.settle).toHaveBeenCalledWith(
      queue,
      "w",
      { state: "queued" },
      2,
      { cycle: 1, dispatchId: "dispatch", gone: false, max: 20 },
    );
    expect(agents.dead.has(agent.id)).toBe(false);
  });

  it("the twentieth given up in a row pauses the queue, and one accepted starts over", async () => {
    const { agents, agent, works, jobs, paused, queue, settle } = setup();
    agents.dead.set(agent.id, 18);
    await settle({ error: "http_500" });
    expect(works.settle).toHaveBeenCalledWith(
      queue,
      "w",
      { state: "failed", error: "http_500" },
      2,
      { cycle: 1, dispatchId: "dispatch", gone: false, max: 20 },
    );
    expect(works.discard).not.toHaveBeenCalled();
    await settle(null);
    expect(agents.dead.get(agent.id)).toBe(0);

    agents.dead.set(agent.id, 19);
    jobs.dispatch.mockClear();
    await settle({ error: "http_500" });
    expect(works.discard).toHaveBeenCalledExactlyOnceWith(queue, "paused");
    expect(paused).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: agent.id }),
      "failures",
      20,
    );
    expect(jobs.dispatch).not.toHaveBeenCalled();
  });

  it("an address that is gone pauses it at once", async () => {
    const { paused, settle } = setup();
    await settle({ error: "http_error", statusCode: 410 });
    expect(paused).toHaveBeenCalledWith(expect.anything(), "gone", 20);
  });

  it("does not blame the agent for the last attempt of what it finished", async () => {
    const { agents, agent, works, jobs, settle } = setup();
    agents.dead.set(agent.id, 19);
    works.settle.mockResolvedValue(false);
    await settle({ error: "timeout" });
    expect(agents.dead.get(agent.id)).toBe(19);
    expect(works.discard).not.toHaveBeenCalled();
    expect(jobs.dispatch).toHaveBeenCalledTimes(1);
  });

  it("settles even when the agent was deleted meanwhile", async () => {
    const { works, settle } = setup({ deletedAt: NOW });
    await settle({ error: "http_500" });
    expect(works.settle).toHaveBeenCalledTimes(1);
  });
});
