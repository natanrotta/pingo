import type { ActionDecidedNotifier } from "@modules/ai-actions/application/service/action-decided-notifier";
import { agentWebhookSecretContext } from "@modules/ai-actions/domain/entity/agent.entity";
import type {
  ActionWebhookRequest,
  ActionWebhookResult,
} from "@modules/ai-actions/domain/provider/action-webhook-sender.interface";
import {
  ACCOUNT,
  agentCall,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import { fakeContentCipher, mockLoggerProvider } from "@test/mocks";
import { DecideAiActionUseCase } from "./decide-ai-action.use-case";
import {
  ACTION_WEBHOOK_MAX_ATTEMPTS,
  DeliverActionWebhookUseCase,
} from "./deliver-action-webhook.use-case";

const URL = "https://agent.example.com/hook";

const setup = async ({
  url = URL as string | null,
  fails = false,
  answer = { ok: true } as ActionWebhookResult,
} = {}) => {
  const base = setupActions();
  const agents = new InMemoryAgentsRepository();
  const cipher = fakeContentCipher();
  const agent = agents.seed({
    accountId: ACCOUNT,
    policy: { send_message: "approval" },
    responseWebhookUrl: url,
  });
  agents.secrets.set(
    agent.id,
    cipher.seal(agentWebhookSecretContext(agent.id), "s3cret"),
  );
  const sent: ActionWebhookRequest[] = [];
  const deliver = new DeliverActionWebhookUseCase(
    base.actions,
    agents,
    cipher,
    {
      send: async (request) => {
        sent.push(request);
        return answer;
      },
    },
  );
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
  const job = { accountId: ACCOUNT, actionId: asked.actionId, failures: 0 };
  const answerIt = (decision: "approved" | "refused") =>
    decide.execute({ ...job, userId: "user-1", decision });
  const events = async () =>
    (await base.actions.findEvents(ACCOUNT, asked.actionId)).map(
      ({ type }) => type,
    );
  return { deliver, sent, job, agent, answerIt, events };
};

describe("DeliverActionWebhookUseCase", () => {
  it("tells the agent a yes and that it ran, signed with its own secret", async () => {
    const { deliver, sent, job, agent, answerIt, events } = await setup();
    await answerIt("approved");

    expect(await deliver.execute(job)).toBe("sent");
    expect(sent).toEqual([
      {
        url: URL,
        secret: "s3cret",
        event: expect.objectContaining({
          eventId: `${job.actionId}:decided`,
          type: "action.decided",
          data: expect.objectContaining({
            actionId: job.actionId,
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
    expect(await events()).toContain("webhook_sent");
  });

  it("tells a yes that failed, with the reason", async () => {
    const { deliver, sent, job, answerIt } = await setup({ fails: true });
    await answerIt("approved");
    await deliver.execute(job);

    expect(sent[0]?.event["data"]).toMatchObject({
      decision: "approved",
      result: "failed",
      error: "The chat is gone",
    });
  });

  it("tells a no, with no result", async () => {
    const { deliver, sent, job, answerIt } = await setup();
    await answerIt("refused");
    await deliver.execute(job);

    expect(sent[0]?.event["data"]).toMatchObject({
      decision: "refused",
      result: null,
    });
  });

  it("sends nothing before an answer, nor to an agent with no URL", async () => {
    const pending = await setup();
    expect(await pending.deliver.execute(pending.job)).toBe("skipped");

    const silent = await setup({ url: null });
    await silent.answerIt("approved");
    expect(await silent.deliver.execute(silent.job)).toBe("skipped");
    expect([...pending.sent, ...silent.sent]).toEqual([]);
  });

  it("asks again while the receiver may still take it, then gives up in the history", async () => {
    const answer = { ok: false, retryable: true, error: "timeout" } as const;
    const { deliver, job, answerIt, events } = await setup({ answer });
    await answerIt("approved");

    expect(await deliver.execute(job)).toBe("retry");
    expect(await events()).not.toContain("webhook_failed");
    expect(
      await deliver.execute({
        ...job,
        failures: ACTION_WEBHOOK_MAX_ATTEMPTS - 1,
      }),
    ).toBe("failed");
    expect(await events()).toContain("webhook_failed");
  });

  it("gives up at once on a refusal that will not pass", async () => {
    const answer = {
      ok: false,
      retryable: false,
      error: "blocked_url",
    } as const;
    const { deliver, job, answerIt } = await setup({ answer });
    await answerIt("approved");

    expect(await deliver.execute(job)).toBe("failed");
  });
});
