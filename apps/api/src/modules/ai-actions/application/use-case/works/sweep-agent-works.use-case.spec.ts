import type { AgentQueueNotifier } from "@modules/ai-actions/application/service/agent-queue-notifier";
import {
  mockAgentQueueJobs,
  mockAgentWorksRepository,
} from "@modules/ai-actions/test/mock-agent-works.repository";
import type { SettleAgentWorkUseCase } from "./settle-agent-work.use-case";
import { SweepAgentWorksUseCase } from "./sweep-agent-works.use-case";

const NOW = new Date("2026-12-25T12:00:00Z");

const setup = () => {
  const works = mockAgentWorksRepository();
  const jobs = mockAgentQueueJobs();
  const settle = vi.fn(async () => undefined);
  const loops = vi.fn(async () => undefined);
  const sut = new SweepAgentWorksUseCase(
    works,
    jobs,
    { execute: settle } as unknown as SettleAgentWorkUseCase,
    { loops } as unknown as AgentQueueNotifier,
  );
  return { works, jobs, settle, loops, sut };
};

describe("SweepAgentWorksUseCase", () => {
  beforeEach(() => void vi.useFakeTimers({ now: NOW }));
  afterEach(() => vi.useRealTimers());

  it("settles what only time changes, then looks at the queues that have work", async () => {
    const { works, jobs, loops, sut } = setup();
    const queues = [
      { accountId: "a", agentId: "g1" },
      { accountId: "b", agentId: "g2" },
    ];
    works.withWork.mockResolvedValue(queues);
    await sut.execute();
    const order = [works.expire, works.discardStale, works.withWork, loops].map(
      (step) => step.mock.invocationCallOrder[0]!,
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(jobs.dispatch.mock.calls).toEqual(queues.map((queue) => [queue]));
  });

  it("settles a delivery that ended over a minute ago and nobody was told of", async () => {
    const { works, settle, sut } = setup();
    const lost = {
      accountId: "a",
      agentId: "g1",
      workId: "w",
      cycle: 1,
      dispatchId: "dispatch",
      attempts: 2,
      failure: null,
    };
    works.listUnsettled.mockResolvedValue([lost]);
    await sut.execute();
    expect(works.listUnsettled).toHaveBeenCalledExactlyOnceWith(
      new Date(NOW.getTime() - 60_000),
      1000,
      undefined,
    );
    expect(settle).toHaveBeenCalledExactlyOnceWith(lost);
  });
});
