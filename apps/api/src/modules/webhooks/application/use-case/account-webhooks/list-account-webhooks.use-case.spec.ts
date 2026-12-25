import { makeAccountWebhook } from "@modules/webhooks/test/account-webhook.factory";
import { mockAccountWebhooksRepository } from "@modules/webhooks/test/mock-account-webhooks.repository";
import { ListAccountWebhooksUseCase } from "./list-account-webhooks.use-case";

describe("ListAccountWebhooksUseCase", () => {
  it("shows the account's webhooks, with no secret", async () => {
    const webhooks = mockAccountWebhooksRepository();
    const webhook = makeAccountWebhook({ failed: 3 });
    webhooks.list.mockResolvedValueOnce([webhook]);
    const found = await new ListAccountWebhooksUseCase(webhooks).execute(
      "account-1",
    );
    expect(webhooks.list).toHaveBeenCalledWith("account-1");
    expect(found).toEqual([webhook.toJSON()]);
    expect(found[0]).toMatchObject({ failed: 3 });
  });
});
