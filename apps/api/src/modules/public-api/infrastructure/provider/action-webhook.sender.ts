import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type {
  ActionWebhookRequest,
  ActionWebhookResult,
  IActionWebhookSender,
} from "@modules/ai-actions/domain/provider/action-webhook-sender.interface";
import type { IWebhookSender } from "@modules/webhooks/domain/provider/webhook-sender.interface";

/** An agent's webhook, over the sender of the devices' webhooks: the same
 *  signature and the same refusal of internal addresses. */
@injectable()
export class ActionWebhookSender implements IActionWebhookSender {
  constructor(
    @inject(DI_TOKENS.WebhookSender) private readonly sender: IWebhookSender,
  ) {}

  async send({
    url,
    secret,
    event,
  }: ActionWebhookRequest): Promise<ActionWebhookResult> {
    const sent = await this.sender.send({
      url,
      secret,
      receiverSecret: null,
      event,
    });
    return sent.ok
      ? { ok: true }
      : { ok: false, retryable: sent.retryable, error: sent.error };
  }
}
