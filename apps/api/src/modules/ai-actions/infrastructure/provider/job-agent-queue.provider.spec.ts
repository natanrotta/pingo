import { mockJobQueue } from "@test/mocks";
import {
  AGENT_DISPATCH_QUEUE,
  JobAgentQueueJobs,
} from "./job-agent-queue.provider";

const NOW = new Date("2026-12-25T12:00:00Z");
const LATER = new Date("2026-12-25T12:01:00Z");
const queue = { accountId: "a", agentId: "g" };

it("asks for one job per agent, now unless it is told when", async () => {
  vi.useFakeTimers({ now: NOW });
  const jobs = mockJobQueue();
  const sut = new JobAgentQueueJobs(jobs);
  await sut.dispatch(queue, LATER);
  await sut.dispatch(queue);
  expect(jobs.enqueue.mock.calls).toEqual([
    [AGENT_DISPATCH_QUEUE, queue, { key: "g", runAt: LATER }],
    // With a time: with none it would not bring the other forward.
    [AGENT_DISPATCH_QUEUE, queue, { key: "g", runAt: NOW }],
  ]);
  vi.useRealTimers();
});
