import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { accountWebhookSecretContext } from "@modules/webhooks/domain/entity/account-webhook.entity";
import { makeAccountWebhook } from "@modules/webhooks/test/account-webhook.factory";
import { mockAccountWebhooksRepository } from "@modules/webhooks/test/mock-account-webhooks.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { fakeContentCipher, mockLoggerProvider } from "@test/mocks";
import { CreateAccountWebhookUseCase } from "./create-account-webhook.use-case";

const setup = () => {
  const webhooks = mockAccountWebhooksRepository();
  webhooks.create.mockImplementation(async (data) => makeAccountWebhook(data));
  const pipelines = {
    listSummaries: vi.fn(async () => [{ pipeline: { id: "p1" } }]),
  };
  const cipher = fakeContentCipher();
  const logger = mockLoggerProvider();
  const sut = new CreateAccountWebhookUseCase(
    webhooks,
    pipelines as unknown as IPipelinesRepository,
    cipher,
    logger,
  );
  return { sut, webhooks, cipher, logger };
};
const input = {
  url: "https://e.com/hook",
  eventTypes: ["deal.won" as const],
  pipelineIds: ["p1"],
};

describe("CreateAccountWebhookUseCase", () => {
  it("answers the secret once, and keeps it sealed under the webhook", async () => {
    const { sut, webhooks, cipher } = setup();
    const { webhook, secret } = await sut.execute("account-1", input, "user-1");

    expect(secret).toMatch(/^whsec_[A-Za-z0-9+/]{43}=$/);
    const [saved, max] = webhooks.create.mock.calls[0]!;
    expect(saved).toMatchObject({ accountId: "account-1", ...input });
    expect(max).toBe(5);
    expect(
      cipher.open(accountWebhookSecretContext(saved.id), saved.sealedSecret),
    ).toBe(secret);
    expect(JSON.stringify(webhook)).not.toContain(saved.sealedSecret);
  });

  it("logs who created it, and never the URL", async () => {
    const { sut, logger } = setup();
    await sut.execute("account-1", input, "user-1");
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: "account-1", userId: "user-1" }),
      expect.any(String),
    );
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain("e.com");
  });

  it("refuses a pipeline that is not of the account", async () => {
    const { sut, webhooks } = setup();
    await expect(
      sut.execute(
        "account-1",
        { ...input, pipelineIds: ["p1", "other"] },
        "user-1",
      ),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_NOT_FOUND });
    expect(webhooks.create).not.toHaveBeenCalled();
  });

  it("refuses one more than the account may have", async () => {
    const { sut, webhooks } = setup();
    webhooks.create.mockResolvedValueOnce(null);
    await expect(
      sut.execute("account-1", input, "user-1"),
    ).rejects.toMatchObject({
      code: ErrorCodes.ACCOUNT_WEBHOOK_LIMIT,
    });
  });
});
