import { fakeCrmEventRecorder } from "@modules/pipeline/test/fake-crm-event-recorder";
import {
  CRM_EVENT_QUEUE,
  type NewCrmEvent,
  crmEventOfJob,
} from "./crm-event-recorder";

const AT = new Date("2026-12-08T10:00:00.000Z");

const won: NewCrmEvent = {
  accountId: "a",
  dealId: "d1",
  contactId: "c1",
  type: "won",
  origin: { actor: { type: "user", userId: "u-1" }, source: "dashboard" },
  payload: {},
  occurredAt: AT,
};

const reopened: NewCrmEvent = {
  accountId: "a",
  dealId: "d1",
  contactId: "c1",
  type: "reopened",
  origin: { actor: { type: "agent", agentId: "ag-1" }, source: "mcp" },
  payload: { stageId: "s1", stageName: "Base" },
  aiActionId: "act-1",
};

describe("CrmEventRecorder", () => {
  it("asks for one job per event, keyed by the id it gives the event", async () => {
    const { history, calls } = fakeCrmEventRecorder();
    await history.record(won);
    const [[queue, job, options]] = calls() as [
      ReturnType<typeof calls>[number],
    ];
    expect(queue).toBe(CRM_EVENT_QUEUE);
    expect(job.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(options).toEqual({ key: job.id });
    expect(job).toEqual({
      id: job.id,
      accountId: "a",
      dealId: "d1",
      contactId: "c1",
      type: "won",
      actorUserId: "u-1",
      actorAgentId: null,
      source: "dashboard",
      aiActionId: null,
      payload: {},
      occurredAt: AT.toISOString(),
    });
  });

  it("keeps two events in a row of the same deal: two jobs with different keys", async () => {
    const { history, calls } = fakeCrmEventRecorder();
    await history.record(won);
    await history.record(reopened);
    const keys = calls().map(([, , { key }]) => key);
    expect(keys).toHaveLength(2);
    expect(keys[0]).not.toBe(keys[1]);
    expect(calls().map(([, job]) => [job.dealId, job.type])).toEqual([
      ["d1", "won"],
      ["d1", "reopened"],
    ]);
  });

  it("takes many events at once, and stamps one with no time with now", async () => {
    const { history, jobs } = fakeCrmEventRecorder();
    const before = Date.now();
    await history.record([won, reopened]);
    const [, second] = jobs();
    expect(jobs()).toHaveLength(2);
    expect(second).toMatchObject({
      actorUserId: null,
      actorAgentId: "ag-1",
      source: "mcp",
      aiActionId: "act-1",
    });
    expect(new Date(second!.occurredAt).getTime()).toBeGreaterThanOrEqual(
      before,
    );
  });

  it("never fails the change: an event that was not asked for is logged and reported, the others still go", async () => {
    const { history, queue, logger, reporter } = fakeCrmEventRecorder();
    const down = new Error("queue down");
    queue.enqueue.mockRejectedValueOnce(down);
    await expect(history.record([won, reopened])).resolves.toBeUndefined();
    expect(queue.enqueue).toHaveBeenCalledTimes(2);
    const context = {
      job: CRM_EVENT_QUEUE,
      accountId: "a",
      dealId: "d1",
      type: "won",
    };
    expect(reporter.report).toHaveBeenCalledWith(down, context);
    expect(logger.error).toHaveBeenCalledWith(
      { ...context, error: "Error" },
      expect.any(String),
    );
  });

  it("reads a job back as the event it was", async () => {
    const { history, jobs } = fakeCrmEventRecorder();
    await history.record(reopened);
    const [job] = jobs();
    const event = crmEventOfJob(JSON.parse(JSON.stringify(job)));
    expect(event.id).toBe(job!.id);
    expect(event.origin).toEqual(reopened.origin);
    expect(event.payload).toEqual(reopened.payload);
    expect(event.aiActionId).toBe("act-1");
    expect(event.occurredAt.toISOString()).toBe(job!.occurredAt);
  });
});
