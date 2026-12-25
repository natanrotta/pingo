import type { ActionDecidedNotifier } from "@modules/ai-actions/application/service/action-decided-notifier";
import type { AgentProps } from "@modules/ai-actions/domain/entity/agent.entity";
import {
  ACCOUNT,
  agentCall,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import {
  mockAgentQueueJobs,
  mockAgentWorksRepository,
} from "@modules/ai-actions/test/mock-agent-works.repository";
import { mockLoggerProvider } from "@test/mocks";
import { DecideAiActionUseCase } from "./decide-ai-action.use-case";
import { QueueActionWebhookUseCase } from "./queue-action-webhook.use-case";

const setup = async (overrides: Partial<AgentProps> = {}) => {
  const base = setupActions();
  const agents = new InMemoryAgentsRepository();
  const agent = agents.seed({
    accountId: ACCOUNT,
    policy: { send_message: "approval" },
    ...overrides,
  });
  const works = mockAgentWorksRepository();
  const jobs = mockAgentQueueJobs();
  const sut = new QueueActionWebhookUseCase(base.actions, agents, works, jobs);
  const decide = new DecideAiActionUseCase(
    base.actions,
    base.work,
    { runApproved: async () => null },
    mockLoggerProvider(),
    { notify: async () => undefined } as unknown as ActionDecidedNotifier,
    base.notices,
    agents,
  );
  const { actionId } = await base.run.execute(agentCall({ agent }));
  const answerIt = (decision: "approved" | "refused") =>
    decide.execute({
      accountId: ACCOUNT,
      actionId,
      userId: "user-1",
      decision,
    });
  const queue = { accountId: ACCOUNT, agentId: agent.id };
  const run = () => sut.execute(ACCOUNT, actionId);
  return { run, works, jobs, actionId, queue, answerIt };
};

describe("QueueActionWebhookUseCase", () => {
  it.each(["approved", "refused"] as const)(
    "puts what was %s in the queue of who asked, URL or not",
    async (decision) => {
      const { run, works, jobs, actionId, queue, answerIt } = await setup();
      await answerIt(decision);
      await run();
      expect(works.addAnswer).toHaveBeenCalledExactlyOnceWith(queue, actionId);
      expect(jobs.dispatch).toHaveBeenCalledExactlyOnceWith(queue);
    },
  );

  it("tells nothing before an answer", async () => {
    const { run, works } = await setup();
    await run();
    expect(works.addAnswer).not.toHaveBeenCalled();
  });

  it.each([
    { hears: { "action.decided": false } },
    { queuePaused: { at: new Date(), reason: "manual" as const } },
  ])("tells nothing to an agent that does not hear it: %j", async (props) => {
    const { run, works, jobs, answerIt } = await setup(props);
    await answerIt("approved");
    await run();
    expect(works.addAnswer).not.toHaveBeenCalled();
    expect(jobs.dispatch).not.toHaveBeenCalled();
  });
});
