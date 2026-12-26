import { startBulkJobs } from "@modules/bulk/infrastructure/bulk-worker";
import { PgBossJobQueue } from "@core/provider/queue";
import { startMediaJobs } from "@modules/conversations/infrastructure/job/media.job";
import { startScheduledMessageJobs } from "@modules/conversations/infrastructure/job/scheduled-messages.job";
import { startCustomFieldErasureJobs } from "@modules/custom-fields/infrastructure/job/custom-field-erasure.job";
import { startCustomFieldRolloutJobs } from "@modules/custom-fields/infrastructure/job/custom-field-rollout.job";
import { startDeviceProfileJobs } from "@modules/devices/infrastructure/job/device-profile.job";
import { startEmailSendJobs } from "@modules/email-marketing/infrastructure/job/email-sends.job";
import { startStalledDealJobs } from "@modules/pipeline/infrastructure/job/stalled-deals.job";
import { startReplyJobs } from "@modules/replies/infrastructure/job/replies.job";
import { startContactImportJobs } from "@modules/contacts/infrastructure/job/contact-imports.job";
import { startActionNoticeJobs } from "@modules/ai-actions/infrastructure/job/action-notice.job";
import { startActionWebhookJobs } from "@modules/ai-actions/infrastructure/job/action-webhook.job";
import { startAgentWorkJobs } from "@modules/ai-actions/infrastructure/job/agent-works.job";
import { startAiActionJobs } from "@modules/ai-actions/infrastructure/job/ai-actions.job";
import { startAccountEventJobs } from "@modules/webhooks/infrastructure/job/account-events.job";
import { startWebhookJobs } from "@modules/webhooks/infrastructure/job/webhook.job";
import { startBackgroundJobs } from "./background-jobs";

const calls = vi.hoisted(() => [] as string[]);
const queue = vi.hoisted(() => ({
  stop: vi.fn(async () => {
    calls.push("queue.stop");
  }),
}));
const tracker = vi.hoisted(() => ({
  stopAll: vi.fn(() => {
    calls.push("tracker.stopAll");
  }),
}));
const stopDaily = vi.hoisted(() =>
  vi.fn(async () => {
    calls.push("daily.stop");
  }),
);
const unsubscribe = vi.hoisted(() => ({
  webhooks: vi.fn(() => calls.push("webhooks.unsubscribe")),
  events: vi.fn(() => calls.push("events.unsubscribe")),
  media: vi.fn(() => calls.push("media.unsubscribe")),
  notices: vi.fn(() => calls.push("notices.unsubscribe")),
}));
const Queue = vi.hoisted(() => class {});
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: {
    resolve: (token: unknown) => (token === Queue ? queue : tracker),
  },
}));
vi.mock("@core/provider/queue", () => ({ PgBossJobQueue: Queue }));
vi.mock("./event-inbox-jobs", () => ({
  startInboxJobs: vi.fn(async () => undefined),
}));
vi.mock("./daily", () => ({ startDaily: vi.fn(() => stopDaily) }));
vi.mock("@core/http/logger", () => ({ logger: { error: vi.fn() } }));
vi.mock("@modules/email-marketing/infrastructure/job/email-sends.job", () => ({
  startEmailSendJobs: vi.fn(async () => undefined),
}));
vi.mock("@modules/webhooks/infrastructure/job/webhook.job", () => ({
  startWebhookJobs: vi.fn(async () => unsubscribe.webhooks),
}));
vi.mock("@modules/webhooks/infrastructure/job/account-events.job", () => ({
  startAccountEventJobs: vi.fn(async () => unsubscribe.events),
}));
vi.mock("@modules/conversations/infrastructure/job/media.job", () => ({
  startMediaJobs: vi.fn(async () => unsubscribe.media),
}));
vi.mock(
  "@modules/conversations/infrastructure/job/scheduled-messages.job",
  () => ({ startScheduledMessageJobs: vi.fn(async () => undefined) }),
);
vi.mock("@modules/devices/infrastructure/job/device-profile.job", () => ({
  startDeviceProfileJobs: vi.fn(async () => undefined),
}));
vi.mock("@modules/pipeline/infrastructure/job/stalled-deals.job", () => ({
  startStalledDealJobs: vi.fn(async () => undefined),
}));
vi.mock("@modules/replies/infrastructure/job/replies.job", () => ({
  startReplyJobs: vi.fn(async () => undefined),
}));
vi.mock("@modules/contacts/infrastructure/job/contact-imports.job", () => ({
  startContactImportJobs: vi.fn(async () => undefined),
}));
vi.mock(
  "@modules/custom-fields/infrastructure/job/custom-field-rollout.job",
  () => ({ startCustomFieldRolloutJobs: vi.fn(async () => undefined) }),
);
vi.mock(
  "@modules/custom-fields/infrastructure/job/custom-field-erasure.job",
  () => ({ startCustomFieldErasureJobs: vi.fn(async () => undefined) }),
);
vi.mock("@modules/ai-actions/infrastructure/job/action-webhook.job", () => ({
  startActionWebhookJobs: vi.fn(async () => undefined),
}));
vi.mock("@modules/ai-actions/infrastructure/job/ai-actions.job", () => ({
  startAiActionJobs: vi.fn(async () => undefined),
}));
vi.mock("@modules/ai-actions/infrastructure/job/agent-works.job", () => ({
  startAgentWorkJobs: vi.fn(async () => undefined),
}));
vi.mock("@modules/ai-actions/infrastructure/job/action-notice.job", () => ({
  startActionNoticeJobs: vi.fn(async () => unsubscribe.notices),
}));

vi.mock("@modules/bulk/infrastructure/bulk-worker", () => ({
  startBulkJobs: vi.fn(async () => undefined),
}));
describe("startBackgroundJobs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    calls.length = 0;
  });

  it("starts the jobs of every module on the one queue", async () => {
    await startBackgroundJobs()();
    for (const start of [
      startEmailSendJobs,
      startWebhookJobs,
      startAccountEventJobs,
      startMediaJobs,
      startScheduledMessageJobs,
      startDeviceProfileJobs,
      startReplyJobs,
      startBulkJobs,
      startStalledDealJobs,
      startContactImportJobs,
      startCustomFieldRolloutJobs,
      startCustomFieldErasureJobs,
      startActionWebhookJobs,
      startAgentWorkJobs,
      startAiActionJobs,
    ]) {
      expect(start).toHaveBeenCalledExactlyOnceWith(
        queue,
        ...(start === startReplyJobs || start === startStalledDealJobs
          ? []
          : [expect.anything()]),
      );
    }
    // Ações da IA is handed how to hear the events of the devices.
    expect(startActionNoticeJobs).toHaveBeenCalledExactlyOnceWith(
      queue,
      expect.anything(),
      expect.any(Function),
    );
    expect(PgBossJobQueue).toBeDefined();
  });

  it("stops the sync now imports, the listeners, the daily tasks, then the queue", async () => {
    await startBackgroundJobs()();
    expect(calls).toEqual([
      "tracker.stopAll",
      "webhooks.unsubscribe",
      "events.unsubscribe",
      "media.unsubscribe",
      "notices.unsubscribe",
      "daily.stop",
      "queue.stop",
    ]);
    expect(tracker.stopAll).toHaveBeenCalledExactlyOnceWith(
      "HISTORY_SYNC_UNAVAILABLE",
      expect.any(Date),
    );
  });
});
