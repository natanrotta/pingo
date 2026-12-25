import type { ActionDecidedNotifier } from "@modules/ai-actions/application/service/action-decided-notifier";
import type { ActionWebhookMessage } from "@modules/ai-actions/domain/provider/agent-webhook-outbox.interface";
import {
  ACCOUNT,
  agentCall,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import { mockLoggerProvider } from "@test/mocks";
import { DecideAiActionUseCase } from "./decide-ai-action.use-case";
import { QueueActionWebhookUseCase } from "./queue-action-webhook.use-case";

const URL = "https://agent.example.com/hook";

const setup = async ({ url = URL as string | null, fails = false } = {}) => {
  const base = setupActions();
  const agents = new InMemoryAgentsRepository();
  const agent = agents.seed({
    accountId: ACCOUNT,
    policy: { send_message: "approval" },
    responseWebhookUrl: url,
  });
  const owed: ActionWebhookMessage[] = [];
  const queue = new QueueActionWebhookUseCase(base.actions, agents, {
    add: async (message) => void owed.push(message),
  });
  const decide = new DecideAiActionUseCase(
    base.actions,
    base.work,
    {
      runApproved: async () => {
        if (fails) throw new Error("The chat is gone");
        return null;
      },
    },
    mockLoggerProvider(),
    { notify: async () => undefined } as unknown as ActionDecidedNotifier,
    base.notices,
    agents,
  );
  const asked = await base.run.execute(agentCall({ agent }));
  const { actionId } = asked;
  const run = () => queue.execute(ACCOUNT, actionId);
  const answerIt = (decision: "approved" | "refused") =>
    decide.execute({
      accountId: ACCOUNT,
      actionId,
      userId: "user-1",
      decision,
    });
  return { run, owed, actionId, agent, answerIt };
};

describe("QueueActionWebhookUseCase", () => {
  it("owes the agent a yes and that it ran", async () => {
    const { run, owed, actionId, agent, answerIt } = await setup();
    await answerIt("approved");
    await run();

    expect(owed).toEqual([
      {
        accountId: ACCOUNT,
        agentId: agent.id,
        actionId,
        event: expect.objectContaining({
          eventId: `${actionId}:decided`,
          type: "action.decided",
          data: expect.objectContaining({
            actionId,
            actionType: "send_message",
            agentId: agent.id,
            decision: "approved",
            decidedVia: "dashboard",
            result: "executed",
            error: null,
            chatId: "chat-1",
          }),
        }),
      },
    ]);
  });

  it("tells a yes that failed, with the reason", async () => {
    const { run, owed, answerIt } = await setup({ fails: true });
    await answerIt("approved");
    await run();

    expect(owed[0]?.event["data"]).toMatchObject({
      decision: "approved",
      result: "failed",
      error: "The chat is gone",
    });
  });

  it("tells a no, with no result", async () => {
    const { run, owed, answerIt } = await setup();
    await answerIt("refused");
    await run();

    expect(owed[0]?.event["data"]).toMatchObject({
      decision: "refused",
      result: null,
    });
  });

  it("owes nothing before an answer, nor to an agent with no URL", async () => {
    const pending = await setup();
    await pending.run();

    const silent = await setup({ url: null });
    await silent.answerIt("approved");
    await silent.run();
    expect([...pending.owed, ...silent.owed]).toEqual([]);
  });
});
