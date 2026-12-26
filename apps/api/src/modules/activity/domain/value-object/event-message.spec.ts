import {
  type AccountEventRecord,
  toEventMessage,
} from "@modules/activity/domain/value-object/event-message";

const subject: AccountEventRecord["subject"] = {
  contactId: "c1",
  dealId: "d1",
  pipelineId: "p1",
  chatId: null,
  campaignId: null,
  assignee: { type: "agent", id: "ag", key: "sdr", name: "SDR" },
  aiActionId: null,
  batchId: null,
};

const record = (
  data: Partial<AccountEventRecord> & Pick<AccountEventRecord, "type">,
): AccountEventRecord => ({
  id: "e1",
  seq: null,
  actor: { type: "user", id: "u1" },
  source: "dashboard",
  subject,
  payload: {},
  occurredAt: new Date("2026-12-25T10:00:00.000Z"),
  ...data,
});

describe("toEventMessage", () => {
  it("is the fact, what it is about and its position", () => {
    const payload = {
      fromStageId: "s1",
      fromStageName: "Contato",
      toStageId: "s2",
      toStageName: "Proposta",
    };
    expect(
      toEventMessage(record({ type: "deal.stage_moved", payload }), 7),
    ).toEqual({
      eventId: "e1",
      type: "deal.stage_moved",
      seq: 7,
      timestamp: "2026-12-25T10:00:00.000Z",
      actor: { type: "user", id: "u1" },
      source: "dashboard",
      data: { ...subject, ...payload },
    });
  });

  it("names a member of the team only by id", () => {
    const { data } = toEventMessage(
      record({
        type: "deal.assigned",
        payload: {
          to: { type: "agent", id: "ag", name: "SDR", color: 1 },
          from: { type: "user", id: "u1", name: "Ana", avatarRef: "bear" },
          taken: false,
        } as AccountEventRecord["payload"],
      }),
      1,
    );
    expect(data).toMatchObject({
      to: { type: "agent", id: "ag", name: "SDR" },
      from: { type: "user", id: "u1" },
      taken: false,
    });
    expect(JSON.stringify(data)).not.toContain("Ana");
  });

  it("is one event for a chat that starts on several deals", () => {
    const payload = {
      by: "contact",
      channel: "WHATSAPP",
      chatId: "ch",
    } as const;
    const started = (id: string, dealId: string) =>
      toEventMessage(
        record({
          id,
          type: "chat.started",
          payload,
          subject: { ...subject, dealId, batchId: "start" },
        }),
        1,
      );
    expect(started("e1", "d1")).toMatchObject({
      eventId: "start",
      data: { batchId: null, dealId: null, pipelineId: null },
    });
    expect(started("e2", "d2").eventId).toBe("start");
  });

  it("keeps inside what an agent wrote", () => {
    const { data } = toEventMessage(
      record({
        type: "action.requested",
        payload: { kind: "send_message", title: "Falar com Bia" },
      }),
      1,
    );
    expect(data).toEqual({ ...subject, kind: "send_message" });
  });
});
