import { mockJobQueue } from "@test/mocks";
import {
  JobScheduledMessageQueue,
  SCHEDULED_MESSAGE_SEND_QUEUE,
} from "./job-scheduled-message-queue.provider";

const AT = new Date("2026-12-12T12:00:00.000Z");

describe("JobScheduledMessageQueue", () => {
  it("asks for one job per message and time, due at that time", async () => {
    const jobs = mockJobQueue();
    await new JobScheduledMessageQueue(jobs).sendAt("a", "s1", AT);
    expect(jobs.enqueue).toHaveBeenCalledExactlyOnceWith(
      SCHEDULED_MESSAGE_SEND_QUEUE,
      { accountId: "a", id: "s1", scheduledAt: "2026-12-12T12:00:00.000Z" },
      { key: "s1@2026-12-12T12:00:00.000Z", runAt: AT },
    );
  });

  it("keeps the key of the time when the job asks for itself later", async () => {
    const jobs = mockJobQueue();
    const later = new Date("2026-12-12T12:02:00.000Z");
    await new JobScheduledMessageQueue(jobs).sendAt("a", "s1", AT, later);
    expect(jobs.enqueue).toHaveBeenCalledWith(
      SCHEDULED_MESSAGE_SEND_QUEUE,
      expect.anything(),
      { key: "s1@2026-12-12T12:00:00.000Z", runAt: later },
    );
  });
});
