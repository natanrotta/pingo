import { DEAL_EVENT_TYPES } from "@pingo/shared-types";
import { crm_event_type } from "@generated/prisma/client";
import { CrmEvent, crmEventPayload } from "./crm-event.entity";

const AT = new Date("2026-12-08T10:00:00.000Z");

const makeEvent = (
  overrides: Partial<ConstructorParameters<typeof CrmEvent>[0]> = {},
) =>
  new CrmEvent({
    id: "event-1",
    accountId: "account-1",
    dealId: "deal-1",
    contactId: "contact-1",
    type: "won",
    origin: { actor: { type: "user", userId: "user-1" }, source: "dashboard" },
    aiActionId: null,
    payload: {},
    occurredAt: AT,
    ...overrides,
  });

describe("CrmEvent", () => {
  it("has the types of the database's enum, in lower case", () => {
    expect(
      Object.values(crm_event_type).map((type) => type.toLowerCase()),
    ).toEqual([...DEAL_EVENT_TYPES]);
  });

  it("is a line of the history on the wire, with its author by name", () => {
    const author = { type: "user" as const, id: "user-1", name: "Ana" };
    expect(makeEvent({ author }).toJSON()).toEqual({
      id: "event-1",
      type: "won",
      actor: author,
      source: "dashboard",
      aiActionId: null,
      payload: {},
      occurredAt: AT.toISOString(),
    });
  });

  it("has no author when Pingo or the contact did it, or when nobody read it", () => {
    const event = makeEvent({
      origin: { actor: null, source: "system" },
      aiActionId: "action-1",
    });
    expect(event.toJSON()).toMatchObject({
      actor: null,
      source: "system",
      aiActionId: "action-1",
    });
    expect(makeEvent().toJSON().actor).toBeNull();
  });

  it("reads the chat of the trigger's `chat_started` in camel case", () => {
    expect(
      crmEventPayload("chat_started", {
        by: "contact",
        channel: "WHATSAPP",
        chat_id: "chat-1",
      }),
    ).toEqual({ by: "contact", channel: "WHATSAPP", chatId: "chat-1" });
    const moved = {
      fromStageId: "a",
      fromStageName: "A",
      toStageId: "b",
      toStageName: "B",
    };
    expect(crmEventPayload("stage_moved", moved)).toEqual(moved);
    expect(crmEventPayload("won", null)).toEqual({});
  });
});
