import { agentWebhookSecretContext } from "@modules/ai-actions/domain/entity/agent.entity";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import type { WebhookResult } from "@modules/webhooks/domain/provider/webhook-sender.interface";
import { actionSubject } from "@modules/webhooks/domain/value-object/delivery-work";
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
} = {}) => {
  const agents = new InMemoryAgentsRepository();
  const cipher = fakeContentCipher();
  const agent = agents.seed({ accountId: ACCOUNT, responseWebhookUrl: url });
  agents.secrets.set(
    agent.id,
    cipher.seal(agentWebhookSecretContext(agent.id), "s3cret"),
  );
  const addEvent = vi.fn(async () => undefined);
  const deliveries = mockWebhookDeliveriesRepository();
  const send = vi.fn(async () => answer);
  const sut = new DeliverAgentWebhooksUseCase(
    deliveries,
    agents,
    { addEvent } as unknown as IAiActionsRepository,
    { send },
    cipher,
    mockAppConfig({ WEBHOOK_MAX_ATTEMPTS: 8 }),
    mockLoggerProvider(),
  );
  const work = {
    accountId: ACCOUNT,
    agentId: agent.id,
    subject: actionSubject("action-1"),
  };
  const run = async (attempts = 1) => {
    const delivery = makeDelivery(work, { attempts });
    deliveries.claimNext.mockResolvedValueOnce(delivery);
    await sut.execute(work);
    return delivery;
  };
  return { run, send, addEvent, agents, agent };
};

describe("DeliverAgentWebhooksUseCase", () => {
  it("sends to the agent's own URL, signed with its secret, and writes it in the action", async () => {
    const { run, send, addEvent } = setup();
    const { event } = await run();
    expect(send).toHaveBeenCalledExactlyOnceWith({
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
  });

  it("writes in the action only the attempt that gives up", async () => {
    const answer = {
      ok: false,
      retryable: true,
      statusCode: null,
      error: "timeout",
    } as const;
    const { run, addEvent } = setup({ answer });
    await run(7);
    expect(addEvent).not.toHaveBeenCalled();
    await run(8);
    expect(addEvent).toHaveBeenCalledExactlyOnceWith(
      ACCOUNT,
      "action-1",
      "webhook_failed",
      { error: "timeout", attempts: 8 },
    );
  });

  it("gives up with no URL, or with a secret sealed with another key", async () => {
    const silent = setup({ url: null });
    await silent.run();
    const broken = setup();
    broken.agents.secrets.set(broken.agent.id, "v1.other");
    await broken.run();
    for (const [{ send, addEvent }, error] of [
      [silent, "no_url"],
      [broken, "unreadable"],
    ] as const) {
      expect(send).not.toHaveBeenCalled();
      expect(addEvent).toHaveBeenCalledWith(
        ACCOUNT,
        "action-1",
        "webhook_failed",
        { error, attempts: 1 },
      );
    }
  });
});
