import { DI_TOKENS } from "@core/container/tokens";
import { FAILED_JOB_RETRY_MS, type JobWorkers } from "@core/provider/queue";
import {
  DispatchAgentWorksUseCase,
  SweepAgentWorksUseCase,
} from "@modules/ai-actions/application/use-case/works";
import { AGENT_DISPATCH_QUEUE } from "@modules/ai-actions/infrastructure/provider/job-agent-queue.provider";
import { mockAgentQueueJobs } from "@modules/ai-actions/test/mock-agent-works.repository";
import {
  AGENT_SWEEP_CRON,
  AGENT_SWEEP_QUEUE,
  runAgentDispatch,
  startAgentWorkJobs,
} from "./agent-works.job";

const registry = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (token: unknown) => registry.get(token) },
}));

const NOW = new Date("2026-12-25T12:00:00Z");
const LATER = new Date("2026-12-25T12:01:00Z");
const queue = { accountId: "a", agentId: "g" };

const setup = () => ({
  dispatch: { execute: vi.fn(async (): Promise<Date | null> => null) },
  jobs: mockAgentQueueJobs(),
  logger: { error: vi.fn() },
});

describe("the jobs of the agents' queues", () => {
  beforeEach(() => void vi.useFakeTimers({ now: NOW }));
  afterEach(() => vi.useRealTimers());

  it("looks again when the next work is due", async () => {
    const deps = setup();
    await runAgentDispatch(queue, deps);
    expect(deps.jobs.dispatch).not.toHaveBeenCalled();
    deps.dispatch.execute.mockResolvedValue(LATER);
    await runAgentDispatch(queue, deps);
    expect(deps.jobs.dispatch).toHaveBeenCalledExactlyOnceWith(queue, LATER);
  });

  it("asks again when it broke, and logs no content", async () => {
    const deps = setup();
    deps.dispatch.execute.mockRejectedValue(new RangeError("db away"));
    await runAgentDispatch(queue, deps);
    expect(deps.jobs.dispatch).toHaveBeenCalledExactlyOnceWith(
      queue,
      new Date(NOW.getTime() + FAILED_JOB_RETRY_MS),
    );
    expect(deps.logger.error).toHaveBeenCalledExactlyOnceWith(
      { job: AGENT_DISPATCH_QUEUE, agentId: "g", error: "RangeError" },
      expect.any(String),
    );
  });

  it("starts the worker of the queues and the sweep of every minute", async () => {
    const { dispatch, jobs, logger } = setup();
    const sweep = { execute: vi.fn(async () => undefined) };
    registry.set(DispatchAgentWorksUseCase, dispatch);
    registry.set(SweepAgentWorksUseCase, sweep);
    registry.set(DI_TOKENS.AgentQueueJobs, jobs);
    const handlers = new Map<string, (job: unknown) => Promise<unknown>>();
    const workers = {
      work: vi.fn(
        async (
          name: string,
          _options: unknown,
          run: (job: unknown) => Promise<unknown>,
        ) => void handlers.set(name, run),
      ),
      schedule: vi.fn(async () => undefined),
    };
    await startAgentWorkJobs(workers as unknown as JobWorkers, logger);
    await handlers.get(AGENT_DISPATCH_QUEUE)!(queue);
    expect(dispatch.execute).toHaveBeenCalledExactlyOnceWith(queue);
    await handlers.get(AGENT_SWEEP_QUEUE)!({});
    expect(sweep.execute).toHaveBeenCalledOnce();
    expect(workers.schedule).toHaveBeenCalledExactlyOnceWith(
      AGENT_SWEEP_QUEUE,
      AGENT_SWEEP_CRON,
    );
  });
});
