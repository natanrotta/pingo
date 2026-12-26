import type { AgentProps } from "@modules/ai-actions/domain/entity/agent.entity";
import {
  ACCOUNT,
  agentCall,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";
import {
  mockAgentQueueJobs,
  mockAgentWorksRepository,
} from "@modules/ai-actions/test/mock-agent-works.repository";
import { QueueActionWebhookUseCase } from "./queue-action-webhook.use-case";

const setup = async (overrides: Partial<AgentProps> = {}) => {
  const base = setupActions();
  const agent = base.agents.seed({
    accountId: ACCOUNT,
    policy: { send_message: "approval" },
    ...overrides,
  });
  const works = mockAgentWorksRepository();
  const jobs = mockAgentQueueJobs();
  const sut = new QueueActionWebhookUseCase(
    base.actions,
    base.agents,
    works,
    jobs,
  );
  const { actionId } = await base.run.execute(agentCall({ agent }));
  const answerIt = (decision: "approved" | "refused") =>
    base.decide.execute({
      accountId: ACCOUNT,
      actionId,
      userId: "user-1",
      decision,
    });
  const queue = { accountId: ACCOUNT, agentId: agent.id };
  const run = () => sut.execute(ACCOUNT, actionId);
  const runIt = () =>
    base.execute.execute({ accountId: ACCOUNT, id: actionId });
  return { ...base, run, works, jobs, actionId, queue, answerIt, runIt };
};

describe("QueueActionWebhookUseCase", () => {
  it.each(["approved", "refused"] as const)(
    "puts what was %s in the queue of who asked, URL or not",
    async (decision) => {
      const { run, works, jobs, actionId, queue, answerIt, runIt } =
        await setup();
      await answerIt(decision);
      await runIt();
      await run();
      expect(works.addAnswer).toHaveBeenCalledExactlyOnceWith(queue, actionId);
      expect(jobs.dispatch).toHaveBeenCalledExactlyOnceWith(queue);
    },
  );

  it("tells a yes only once it ran, and what nobody answered once it expired", async () => {
    const yes = await setup();
    await yes.answerIt("approved");
    await yes.run();
    expect(yes.works.addAnswer).not.toHaveBeenCalled();

    const late = await setup();
    await late.actions.transition(ACCOUNT, late.actionId, ["pending"], {
      status: "expired",
      event: { type: "expired" },
    });
    await late.run();
    expect(late.works.addAnswer).toHaveBeenCalledOnce();
  });

  it("does not replay a decision from before the queue resumed", async () => {
    const { actions, actionId, answerIt, works, jobs, run } = await setup({
      hearsSince: new Date("2026-12-24T12:00:00Z"),
    });
    await answerIt("refused");
    actions.rows.find(({ id }) => id === actionId)!.decidedAt = new Date(
      "2026-12-24T11:59:59Z",
    );
    await run();
    expect(works.addAnswer).not.toHaveBeenCalled();
    expect(jobs.dispatch).not.toHaveBeenCalled();
  });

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
    await answerIt("refused");
    await run();
    expect(works.addAnswer).not.toHaveBeenCalled();
    expect(jobs.dispatch).not.toHaveBeenCalled();
  });
});
