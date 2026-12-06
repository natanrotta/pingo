import { DI_TOKENS } from "@core/container/tokens";
import { runMediaStore } from "@modules/conversations/infrastructure/job/media.job";
import { runDeviceProfiles } from "@modules/devices/infrastructure/job/device-profile.job";
import {
  runEmailSchedulePromote,
  runEmailSends,
} from "@modules/email-marketing/infrastructure/job/email-sends.job";
import { runOfficialHealthChecks } from "@modules/whatsapp-official/infrastructure/job/official.job";
import { startBackgroundJobs } from "./background-jobs";
import { runInterruptedSends } from "./interrupted-sends";
import { startRepeating } from "./start-repeating";

const stop = vi.hoisted(() => vi.fn(async () => undefined));
const config = vi.hoisted(() => ({ WHATSAPP_OFFICIAL_ENABLED: true }));
const tracker = vi.hoisted(() => ({ stopAll: vi.fn() }));
vi.mock("@core/config", () => ({ env: config }));
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: () => tracker },
}));
vi.mock("./start-repeating", () => ({ startRepeating: vi.fn(() => stop) }));
vi.mock("./daily", () => ({ startDaily: vi.fn(() => stop) }));
vi.mock("@core/http/logger", () => ({ logger: { error: vi.fn() } }));
vi.mock("@modules/alerts/infrastructure/job/alerts.job", () => ({
  runAlerts: vi.fn(),
}));
vi.mock("./interrupted-sends", () => ({
  INTERRUPTED_SENDS_INTERVAL_MS: 60_000,
  runInterruptedSends: vi.fn(),
}));
vi.mock("@modules/conversations/infrastructure/job/media.job", () => ({
  MEDIA_STORE_INTERVAL_MS: 5_000,
  runMediaStore: vi.fn(),
}));
vi.mock("@modules/devices/infrastructure/job/device-profile.job", () => ({
  DEVICE_PROFILE_INTERVAL_MS: 5_000,
  runDeviceProfiles: vi.fn(),
}));
vi.mock("@modules/email-marketing/infrastructure/job/email-sends.job", () => ({
  EMAIL_SENDS_INTERVAL_MS: 60_000,
  EMAIL_SCHEDULE_PROMOTE_INTERVAL_MS: 30_000,
  runEmailSends: vi.fn(),
  runEmailSchedulePromote: vi.fn(),
}));
vi.mock("@modules/replies/infrastructure/job/replies.job", () => ({
  runReplies: vi.fn(),
}));
vi.mock("@modules/webhooks/infrastructure/job/webhook.job", () => ({
  startWebhookLoop: vi.fn(() => stop),
}));
vi.mock("@modules/whatsapp-official/infrastructure/job/official.job", () => ({
  OFFICIAL_HEALTH_INTERVAL_MS: 5_000,
  runOfficialHealthChecks: vi.fn(),
}));

const started = () =>
  vi.mocked(startRepeating).mock.calls.map(([name]) => name);

describe("startBackgroundJobs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    config.WHATSAPP_OFFICIAL_ENABLED = true;
  });

  it("starts every loop in the one kind of process", () => {
    startBackgroundJobs();
    expect(started()).toEqual([
      "alerts",
      "interrupted-sends",
      "replies",
      "media-store",
      "device-profiles",
      "email-sends",
      "email-schedule-promote",
      "official-health",
    ]);
  });

  it.each([
    ["interrupted-sends", 60_000, runInterruptedSends],
    ["media-store", 5_000, runMediaStore],
    ["device-profiles", 5_000, runDeviceProfiles],
    ["email-sends", 60_000, runEmailSends],
    ["email-schedule-promote", 30_000, runEmailSchedulePromote],
    ["official-health", 5_000, runOfficialHealthChecks],
  ] as const)("runs %s every %d ms", (name, interval, task) => {
    startBackgroundJobs();
    expect(startRepeating).toHaveBeenCalledWith(
      name,
      interval,
      task,
      expect.anything(),
    );
  });

  it("checks no official number without the official API", () => {
    config.WHATSAPP_OFFICIAL_ENABLED = false;
    startBackgroundJobs();
    expect(started()).not.toContain("official-health");
  });

  it("stops the sync now imports, then every job it started", async () => {
    await startBackgroundJobs()();
    // Eight repeating jobs, the webhook loop and the daily tasks.
    expect(stop).toHaveBeenCalledTimes(10);
    expect(tracker.stopAll).toHaveBeenCalledExactlyOnceWith(
      "HISTORY_SYNC_UNAVAILABLE",
      expect.any(Date),
    );
    expect(tracker.stopAll.mock.invocationCallOrder[0]).toBeLessThan(
      Math.min(...stop.mock.invocationCallOrder),
    );
    expect(DI_TOKENS.HistorySyncTracker).toBeDefined();
  });
});
