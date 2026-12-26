import type { SettleAgentWorkUseCase } from "@modules/ai-actions/application/use-case/works";
import { agentWebhookSecretContext } from "@modules/ai-actions/domain/entity/agent.entity";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import type { WebhookResult } from "@modules/webhooks/domain/provider/webhook-sender.interface";
import { mockWebhookDeliveriesRepository } from "@modules/webhooks/test/mock-webhook-deliveries.repository";
import { makeDelivery } from "@modules/webhooks/test/webhook-delivery.factory";
import {
  fakeContentCipher,
  mockAppConfig,
  mockLoggerProvider,
} from "@test/mocks";
import { DeliverAgentWebhooksUseCase } from "./deliver-agent-webhooks.use-case";

const ACCOUNT = "account-1";

const setup = ({
  answer = { ok: true, statusCode: 200 } as WebhookResult,
  url = "https://agent.example.com/hook" as string | null,
  subject = "action:action-1",
  workId = "w1" as string | null,
} = {}) => {
  const agents = new InMemoryAgentsRepository();
  const cipher = fakeContentCipher();
  const agent = agents.seed({ accountId: ACCOUNT, responseWebhookUrl: url });
  agents.secrets.set(
    agent.id,
    cipher.seal(agentWebhookSecretContext(agent.id), "s3cret"),
  );
  const addEvent = vi.fn(async () => undefined);
  const settle = vi.fn(async () => undefined);
  const deliveries = mockWebhookDeliveriesRepository();
  const send = vi.fn(async () => answer);
  const sut = new DeliverAgentWebhooksUseCase(
    deliveries,
    agents,
    { addEvent } as unknown as IAiActionsRepository,
    { execute: settle } as unknown as SettleAgentWorkUseCase,
    { send },
    cipher,
    mockAppConfig({ WEBHOOK_MAX_ATTEMPTS: 3 }),
    mockLoggerProvider(),
  );
  const work = {
    accountId: ACCOUNT,
    agentId: agent.id,
    subject,
  };
  const run = async (attempts = 1) => {
    const delivery = makeDelivery(work, {
      attempts,
      event: { eventId: "e1", ...(workId && { data: { workId } }) },
    });
    deliveries.claimNext.mockResolvedValueOnce(delivery);
    await sut.execute(work);
    return delivery;
  };
  return { run, send, addEvent, settle, agents, agent, deliveries };
};

describe("DeliverAgentWebhooksUseCase", () => {
  it("sends to the agent's own URL, signed with its secret, and writes it in the action", async () => {
    const { run, send, addEvent, settle, agent } = setup();
    const { event } = await run();
    expect(send).toHaveBeenCalledExactlyOnceWith({
      beforePost: expect.any(Function),
      url: "https://agent.example.com/hook",
      secret: "s3cret",
      receiverSecret: null,
      event,
    });
    expect(addEvent).toHaveBeenCalledExactlyOnceWith(
      ACCOUNT,
      "action-1",
      "webhook_sent",
    );
    expect(settle).toHaveBeenCalledExactlyOnceWith({
      accountId: ACCOUNT,
      agentId: agent.id,
      workId: "w1",
      cycle: 1,
      dispatchId: null,
      attempts: 1,
      failure: null,
    });
  });

  it("ignores late acceptance and refusal for the work and action history", async () => {
    const accepted = setup();
    accepted.deliveries.markDelivered.mockResolvedValueOnce(false);
    const gone = setup({
      answer: {
        ok: false,
        retryable: false,
        statusCode: 410,
        error: "http_error",
      },
    });
    gone.deliveries.markFailed.mockResolvedValueOnce(false);
    for (const { run, settle, addEvent } of [accepted, gone]) {
      await run();
      expect(settle).not.toHaveBeenCalled();
      expect(addEvent).not.toHaveBeenCalled();
    }
  });

  it("writes in the action only the attempt that gives up", async () => {
    const answer = {
      ok: false,
      retryable: true,
      statusCode: null,
      error: "timeout",
    } as const;
    const { run, addEvent, settle } = setup({ answer });
    await run(2);
    expect(addEvent).not.toHaveBeenCalled();
    expect(settle).not.toHaveBeenCalled();
    await run(3);
    expect(addEvent).toHaveBeenCalledExactlyOnceWith(
      ACCOUNT,
      "action-1",
      "webhook_failed",
      { error: "timeout", attempts: 3 },
    );
  });

  it("gives up with a secret sealed with another key", async () => {
    const { agents, agent, run, send, addEvent, settle } = setup();
    agents.secrets.set(agent.id, "v1.other");
    await run();
    expect(send).not.toHaveBeenCalled();
    expect(addEvent).toHaveBeenCalledWith(
      ACCOUNT,
      "action-1",
      "webhook_failed",
      { error: "unreadable", attempts: 1 },
    );
    expect(settle).toHaveBeenCalledWith(
      expect.objectContaining({
        failure: { error: "unreadable", statusCode: null },
      }),
    );
  });

  it("with no URL the work goes back to the queue, and nothing failed", async () => {
    const { run, addEvent, settle } = setup({ url: null });
    await run();
    expect(settle).toHaveBeenCalledWith(
      expect.objectContaining({
        failure: { error: "no_url", statusCode: null },
      }),
    );
    expect(addEvent).not.toHaveBeenCalled();
  });

  it("tells an address that is gone, and tries again one that does not know it yet", async () => {
    const refusal = (statusCode: number) => ({
      answer: {
        ok: false,
        retryable: false,
        statusCode,
        error: "http_error",
      } as WebhookResult,
    });
    const gone = setup(refusal(410));
    await gone.run();
    expect(gone.settle).toHaveBeenCalledWith(
      expect.objectContaining({
        failure: { error: "http_error", statusCode: 410 },
      }),
    );
    const early = setup(refusal(401));
    await early.run();
    expect(early.settle).not.toHaveBeenCalled();
  });

  it("a deal is in no action's history, and what was owed before the queues has no work", async () => {
    const deal = setup({ subject: "deal:d1" });
    await deal.run();
    expect(deal.addEvent).not.toHaveBeenCalled();
    expect(deal.settle).toHaveBeenCalledOnce();

    const old = setup({ workId: null });
    await old.run();
    expect(old.addEvent).toHaveBeenCalledOnce();
    expect(old.settle).not.toHaveBeenCalled();
  });
});
