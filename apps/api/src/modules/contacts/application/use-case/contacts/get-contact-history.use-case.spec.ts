import {
  ACCOUNT_EVENT_TYPES,
  type AccountEventType,
  DEVICE_TYPES,
} from "@pingo/shared-types";
import type { AccountEventFact } from "@modules/activity/domain/entity/account-event.entity";
import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { InMemoryAccountEventsRepository } from "@modules/activity/test/in-memory-account-events.repository";
import { InMemoryContactsRepository } from "@modules/contacts/test/in-memory-contacts.repository";
import { InMemoryTagsRepository } from "@modules/contacts/test/in-memory-tags.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { GetContactHistoryUseCase } from "./get-contact-history.use-case";

const setup = async () => {
  const contacts = new InMemoryContactsRepository(new InMemoryTagsRepository());
  const ana = await contacts.create({
    accountId: "a",
    name: "Ana",
    nameSource: "USER",
    email: null,
    phone: null,
    tagIds: [],
    source: "MANUAL",
    origin: SYSTEM_ORIGIN,
  });
  const events = new InMemoryAccountEventsRepository();
  let minute = 0;
  const seed = (fact: AccountEventFact, contactId = ana.id) =>
    events.seed({
      id: `e-${minute}`,
      accountId: "a",
      dealId: null,
      contactId,
      origin: SYSTEM_ORIGIN,
      ...fact,
      occurredAt: new Date(Date.UTC(2026, 11, 8, 10, minute++)),
    });
  seed({ type: "contact.created", payload: { source: "MANUAL" } });
  seed({ type: "deal.won", payload: {} });
  seed({
    type: "chat.started",
    payload: { by: "contact", channel: "WHATSAPP", chatId: "chat-1" },
  });
  seed({
    type: "chat.message_received",
    payload: {
      chatId: "chat-1",
      channel: "WHATSAPP",
      deviceId: "d1",
      messageId: "m1",
      messageType: "text",
      isGroup: false,
      by: "contact",
    },
  });
  seed({ type: "deal.won", payload: {} }, "somebody-else");
  const sut = new GetContactHistoryUseCase(contacts, events);
  const read = async (
    input: Partial<Parameters<typeof sut.execute>[0]> = {},
  ): Promise<AccountEventType[]> =>
    (
      await sut.execute({
        accountId: "a",
        contactId: ana.id,
        types: ACCOUNT_EVENT_TYPES,
        channels: DEVICE_TYPES,
        ...input,
      })
    ).events.map(({ type }) => type);
  return { events, read };
};

describe("GetContactHistoryUseCase", () => {
  it("lists what happened to the contact, its deals and its chats, the newest first, and no message", async () => {
    const { read } = await setup();
    expect(await read()).toEqual([
      "chat.started",
      "deal.won",
      "contact.created",
    ]);
    expect(await read({ limit: 1 })).toEqual(["chat.started"]);
  });

  it("filters by kind, always inside what the reader may see", async () => {
    const { read } = await setup();
    expect(await read({ kind: "deal" })).toEqual(["deal.won"]);
    expect(await read({ kind: "agent" })).toEqual([]);
    expect(await read({ types: ["contact.created"] })).toEqual([
      "contact.created",
    ]);
    expect(await read({ types: ["contact.created"], kind: "deal" })).toEqual(
      [],
    );
    expect(await read({ channels: ["INSTAGRAM"] })).toEqual([
      "deal.won",
      "contact.created",
    ]);
  });

  it("is 404 for another account's contact, reading nothing", async () => {
    const { read, events } = await setup();
    const list = vi.spyOn(events, "listByContact");
    await expect(read({ accountId: "b" })).rejects.toMatchObject({
      code: ErrorCodes.CONTACT_NOT_FOUND,
    });
    expect(list).not.toHaveBeenCalled();
  });
});
