import { container } from "tsyringe";
import { EventInbox, INBOX_QUEUE } from "@core/database/event-inbox";
import type { JobWorkers } from "@core/provider/queue";
import { ApplyWebhookUseCase } from "@modules/whatsapp-official/application/use-case/webhooks/apply-webhook.use-case";
import { ApplyInstagramWebhookUseCase } from "@modules/instagram/application/use-case/webhooks/apply-instagram-webhook.use-case";
import { ReceiveEmailWebhookUseCase } from "@modules/email-marketing/application/use-case/webhook/receive-email-webhook.use-case";

export async function startInboxJobs(queue: JobWorkers) {
  const inbox = container.resolve(EventInbox);
  await queue.work<{ id: string }>(INBOX_QUEUE, { concurrency: 4 }, ({ id }) =>
    inbox.process(id, (event) => {
      switch (event.source) {
        case "whatsapp":
          return container.resolve(ApplyWebhookUseCase).retry(event);
        case "instagram":
          return container.resolve(ApplyInstagramWebhookUseCase).retry(event);
        case "email":
          return container.resolve(ReceiveEmailWebhookUseCase).retry(event);
      }
    }),
  );
  await queue.work("event-inbox-sweep", { concurrency: 1 }, () =>
    inbox.sweep(),
  );
  await queue.schedule("event-inbox-sweep", "* * * * *");
}
