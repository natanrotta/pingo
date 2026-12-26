import { type AccountEventType, PLATFORM_FEATURES } from "@pingo/shared-types";
import type { IAccountEventFeedRepository } from "@modules/activity/domain/repository/account-event-feed-repository.interface";
import type { AccountEventRecord } from "@modules/activity/domain/value-object/event-message";
import type { WorkSubject } from "@modules/ai-actions/domain/value-object/agent-dispatch";
import type { AiAction } from "@modules/ai-actions/domain/entity/ai-action.entity";
import {
  ACCOUNT,
  agentCall,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";
import {
  mockAgentWorksRepository,
  waitingWork,
} from "@modules/ai-actions/test/mock-agent-works.repository";
import { makeAgent } from "@modules/ai-actions/test/agent.factory";
import { AgentWorkMessages, decisionOf } from "./agent-work-messages";

const NOW = new Date("2026-12-25T12:00:00Z");
const queue = { accountId: ACCOUNT, agentId: makeAgent().id };

const event = (
  id: string,
  seq: number,
  type: AccountEventType = "deal.won",
  subject: Partial<AccountEventRecord["subject"]> = {},
) => ({
  id,
  seq,
  type,
  actor: null,
  source: "dashboard" as const,
  subject: {
    contactId: "c1",
    dealId: "d1",
    pipelineId: "p1",
    chatId: null,
    campaignId: null,
    assignee: null,
    aiActionId: null,
    batchId: null,
    ...subject,
  },
  payload: {},
  occurredAt: NOW,
});

const setup = async () => {
  const { actions, run } = setupActions();
  const works = mockAgentWorksRepository();
  const findByIds = vi
    .fn<IAccountEventFeedRepository["findByIds"]>()
    .mockResolvedValue([]);
  const sut = new AgentWorkMessages(
    works,
    { findByIds } as unknown as IAccountEventFeedRepository,
    actions,
  );
  const { actionId } = await run.execute(
    agentCall({ agent: makeAgent({ policy: { send_message: "approval" } }) }),
  );
  const row = actions.rows.find(({ id }) => id === actionId)!;
  const answer = waitingWork("w1", {
    subject: { type: "action", id: actionId },
    isClosed: true,
  });
  return { sut, works, findByIds, actionId, row, answer };
};

describe("AgentWorkMessages", () => {
  it("tells what happened to a subject, in order, and how much more there was", async () => {
    const { sut, works, findByIds } = await setup();
    works.eventIds.mockResolvedValue(["e1", "e2"]);
    findByIds.mockResolvedValue([event("e1", 4), event("e2", 9)]);
    const subject = { type: "deal" as const, id: "d1" };

    const message = await sut.of(
      queue,
      waitingWork("w1", { subject, eventCount: 5 }),
      PLATFORM_FEATURES,
    );

    expect(findByIds).toHaveBeenCalledExactlyOnceWith(ACCOUNT, ["e1", "e2"]);
    expect(message).toMatchObject({
      eventId: "w1",
      type: "agent.work",
      data: {
        workId: "w1",
        agentId: queue.agentId,
        eventTypes: ["deal.won"],
        // Three did not fit: only the deal is known to be the same.
        contactId: null,
        dealId: "d1",
        pipelineId: null,
        chatId: null,
        subject,
        events: [
          { eventId: "e1", seq: 4, type: "deal.won" },
          { eventId: "e2", seq: 9, type: "deal.won" },
        ],
        moreEvents: 3,
      },
    });
  });

  it("says at the top what happened, once each, and the records it is all about", async () => {
    const { sut, works, findByIds } = await setup();
    works.eventIds.mockResolvedValue(["e1", "e2", "e3"]);
    findByIds.mockResolvedValue([
      event("e1", 1, "deal.assigned"),
      event("e2", 2, "deal.stage_moved", { dealId: "d2", contactId: "c2" }),
      event("e3", 3, "deal.assigned", { dealId: "d3", contactId: null }),
    ]);
    const { data } = await sut.of(
      queue,
      waitingWork("w1", {
        subject: { type: "batch", id: "b1" },
        eventCount: 3,
        eventTypes: ["deal.assigned", "deal.stage_moved"],
      }),
      PLATFORM_FEATURES,
    );
    expect(data).toMatchObject({
      eventTypes: ["deal.assigned", "deal.stage_moved"],
      contactId: null,
      dealId: null,
      pipelineId: "p1",
      chatId: null,
    });
  });

  it("of what did not fit it says the type, and no record but the subject's", async () => {
    const { sut, works, findByIds } = await setup();
    works.eventIds.mockResolvedValue(["e1"]);
    findByIds.mockResolvedValue([event("e1", 1, "deal.updated")]);
    const body = (subject: WorkSubject) =>
      sut.of(
        queue,
        waitingWork("w1", {
          subject,
          eventCount: 55,
          eventTypes: ["deal.updated", "deal.won"],
        }),
        PLATFORM_FEATURES,
      );
    expect((await body({ type: "deal", id: "d1" })).data).toMatchObject({
      eventTypes: ["deal.updated", "deal.won"],
      dealId: "d1",
      contactId: null,
      pipelineId: null,
      moreEvents: 54,
    });
    expect((await body({ type: "batch", id: "b1" })).data).toMatchObject({
      dealId: null,
      pipelineId: null,
    });
  });

  it("does not infer a common contact when an event expired during assembly", async () => {
    const { sut, works, findByIds } = await setup();
    works.eventIds.mockResolvedValue(["e1", "e2"]);
    findByIds.mockResolvedValue([event("e2", 2)]);
    const { data } = await sut.of(
      queue,
      waitingWork("w1", {
        subject: { type: "batch", id: "b1" },
        eventCount: 2,
      }),
      PLATFORM_FEATURES,
    );
    expect(data).toMatchObject({
      events: [{ eventId: "e2" }],
      moreEvents: 1,
      contactId: null,
      dealId: null,
    });
  });

  it("leaves out what the modules of the reader do not show", async () => {
    const { sut, works, findByIds } = await setup();
    works.eventIds.mockResolvedValue(["e1", "e2"]);
    findByIds.mockResolvedValue([
      event("e1", 1, "deal.tagged"),
      event("e2", 2),
    ]);
    const { data } = await sut.of(
      queue,
      waitingWork("w1", {
        eventCount: 2,
        eventTypes: ["deal.tagged", "deal.won"],
      }),
      ["PIPELINE"],
    );
    expect(data).toMatchObject({
      eventTypes: ["deal.won"],
      events: [{ eventId: "e2" }],
      moreEvents: 0,
    });
  });

  it("a restricted connection gets only the readable part past 50 hidden events", async () => {
    const { sut, works, findByIds } = await setup();
    works.eventPage.mockResolvedValue({
      ids: ["e51"],
      nextAfter: null,
      incomplete: false,
      remaining: 1,
    });
    findByIds.mockResolvedValue([event("e51", 51)]);
    const { data } = await sut.of(
      queue,
      waitingWork("w1", {
        eventCount: 51,
        eventTypes: ["deal.tagged", "deal.won"],
      }),
      ["PIPELINE"],
    );
    expect(data).toMatchObject({
      eventTypes: ["deal.won"],
      events: [{ eventId: "e51" }],
      moreEvents: 0,
    });
    expect(works.eventIds).not.toHaveBeenCalled();
  });

  it("the answer to a request keeps the body it always had, and gains its work", async () => {
    const { sut, actionId, row, answer } = await setup();
    Object.assign(row, {
      status: "executed",
      decidedAt: NOW,
      decidedVia: "dashboard",
    });
    expect(await sut.of(queue, answer, PLATFORM_FEATURES)).toEqual({
      eventId: `${actionId}:decided`,
      type: "action.decided",
      timestamp: NOW.toISOString(),
      data: {
        workId: "w1",
        eventTypes: ["action.decided"],
        actionId,
        actionType: "send_message",
        agentId: queue.agentId,
        decision: "approved",
        decidedVia: "dashboard",
        adjust: false,
        reason: null,
        result: "executed",
        error: null,
        chatId: "chat-1",
        dealId: null,
        contactId: null,
        campaignId: null,
        pipelineId: null,
        occurredAt: NOW.toISOString(),
      },
    });
  });

  it("tells a yes that failed with the reason, and a no with no result", async () => {
    const { sut, row, answer } = await setup();
    Object.assign(row, {
      status: "failed",
      decidedAt: NOW,
      error: "The chat is gone",
    });
    expect((await sut.of(queue, answer, PLATFORM_FEATURES)).data).toMatchObject(
      {
        decision: "approved",
        result: "failed",
        error: "The chat is gone",
      },
    );
    Object.assign(row, { status: "refused", error: null });
    expect((await sut.of(queue, answer, PLATFORM_FEATURES)).data).toMatchObject(
      {
        decision: "refused",
        adjust: false,
        result: null,
        error: null,
      },
    );
  });

  it("tells a no that asks for a change with its reason, and one nobody answered", async () => {
    const { sut, row, answer } = await setup();
    Object.assign(row, {
      status: "refused",
      decidedAt: NOW,
      decisionReason: "Ofereça 10%, não 20%",
    });
    expect((await sut.of(queue, answer, PLATFORM_FEATURES)).data).toMatchObject(
      {
        decision: "refused",
        adjust: true,
        reason: "Ofereça 10%, não 20%",
        result: null,
      },
    );
    Object.assign(row, {
      status: "expired",
      decidedAt: null,
      decisionReason: null,
      expiresAt: NOW,
    });
    expect(await sut.of(queue, answer, PLATFORM_FEATURES)).toMatchObject({
      timestamp: NOW.toISOString(),
      data: {
        decision: "expired",
        decidedVia: null,
        adjust: false,
        reason: null,
        result: null,
        occurredAt: NOW.toISOString(),
      },
    });
  });
});

describe("decisionOf", () => {
  const action = (status: string, decidedAt: string | null = "x") =>
    ({ status, decidedAt }) as unknown as AiAction;

  it.each([
    ["executed", "approved"],
    ["failed", "approved"],
    ["approved", null],
    ["executing", null],
    ["unconfirmed", null],
    ["cancelled", null],
    ["refused", "refused"],
    ["pending", null],
    ["handoff_assumed", null],
  ])("%s was %s", (status, decision) => {
    expect(decisionOf(action(status))).toBe(decision);
  });

  it("what nobody answered has none, unless it expired", () => {
    expect(decisionOf(action("failed", null))).toBeNull();
    expect(decisionOf(action("executed", null))).toBeNull();
    expect(decisionOf(action("expired", null))).toBe("expired");
  });
});
