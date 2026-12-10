import { FAILED_JOB_RETRY_MS } from "@core/provider/queue";
import {
  CRM_EVENT_QUEUE,
  type CrmEventJob,
} from "@modules/pipeline/application/service/crm-event-recorder";
import { InMemoryCrmEventsRepository } from "@modules/pipeline/test/in-memory-crm-events.repository";
import { DatabaseUnavailableError, InternalError } from "@shared/error";
import {
  mockErrorReporter,
  mockJobQueue,
  mockLoggerProvider,
} from "@test/mocks";
import { CRM_EVENT_MAX_FAILURES, runCrmEvent } from "./crm-event.job";

const job: CrmEventJob = {
  id: "event-1",
  accountId: "a",
  dealId: "d1",
  contactId: "c1",
  type: "stage_moved",
  actorUserId: null,
  actorAgentId: "ag-1",
  source: "mcp",
  aiActionId: "act-1",
  payload: {
    fromStageId: "s1",
    fromStageName: "Base",
    toStageId: "s2",
    toStageName: "Proposta",
  },
  occurredAt: "2026-12-08T10:00:00.000Z",
};

const setup = () => {
  const events = new InMemoryCrmEventsRepository();
  const queue = mockJobQueue();
  const logger = mockLoggerProvider();
  const reporter = mockErrorReporter();
  return {
    events,
    queue,
    logger,
    reporter,
    deps: { events, queue, logger, reporter },
  };
};

describe("crm-event job", () => {
  it("inserts the event as it was recorded", async () => {
    const { events, deps, queue } = setup();
    await runCrmEvent(job, deps);
    const [event] = await events.listByDeal("a", "d1", 10);
    expect(event).toMatchObject({
      id: "event-1",
      contactId: "c1",
      type: "stage_moved",
      origin: { actor: { type: "agent", agentId: "ag-1" }, source: "mcp" },
      aiActionId: "act-1",
      payload: job.payload,
    });
    expect(event!.occurredAt.toISOString()).toBe(job.occurredAt);
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it("inserts once when the job runs twice", async () => {
    const { events, deps } = setup();
    await runCrmEvent(job, deps);
    await runCrmEvent(job, deps);
    expect(await events.listByDeal("a", "d1", 10)).toHaveLength(1);
  });

  it("asks for itself a minute later, with the same key, when the database is away", async () => {
    const { events, deps, queue, logger, reporter } = setup();
    vi.spyOn(events, "insert").mockRejectedValueOnce(
      new DatabaseUnavailableError(),
    );
    const before = Date.now();
    await runCrmEvent(job, deps);
    expect(queue.enqueue).toHaveBeenCalledWith(
      CRM_EVENT_QUEUE,
      { ...job, failures: 1 },
      { key: "event-1", runAt: expect.any(Date) },
    );
    const { runAt } = queue.enqueue.mock.calls[0]![2] as { runAt: Date };
    expect(runAt.getTime()).toBeGreaterThanOrEqual(
      before + FAILED_JOB_RETRY_MS,
    );
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(reporter.report).not.toHaveBeenCalled();
  });

  it("gives up and reports after the last failure in a row", async () => {
    const { events, deps, queue, reporter } = setup();
    const away = new DatabaseUnavailableError();
    vi.spyOn(events, "insert").mockRejectedValue(away);
    await runCrmEvent({ ...job, failures: CRM_EVENT_MAX_FAILURES - 1 }, deps);
    expect(queue.enqueue).not.toHaveBeenCalled();
    expect(reporter.report).toHaveBeenCalledWith(away, {
      job: CRM_EVENT_QUEUE,
      eventId: "event-1",
      accountId: "a",
      dealId: "d1",
      type: "stage_moved",
    });
  });

  it("reports at once a failure that would come back every time", async () => {
    const { events, deps, queue, reporter } = setup();
    const refused = new InternalError("Database error");
    vi.spyOn(events, "insert").mockRejectedValue(refused);
    await expect(runCrmEvent(job, deps)).resolves.toBeUndefined();
    expect(queue.enqueue).not.toHaveBeenCalled();
    expect(reporter.report).toHaveBeenCalledWith(
      refused,
      expect.objectContaining({ eventId: "event-1" }),
    );
  });
});
