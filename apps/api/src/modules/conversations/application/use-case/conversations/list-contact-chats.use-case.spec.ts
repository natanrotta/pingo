import { InMemoryConversationsRepository } from "@modules/conversations/test/in-memory-conversations.repository";
import { ListContactChatsUseCase } from "./list-contact-chats.use-case";

describe("ListContactChatsUseCase", () => {
  const setup = () => {
    const conversations = new InMemoryConversationsRepository("a");
    conversations.addChat({
      id: "old",
      deviceId: "d1",
      jid: "1@lid",
      contactId: "c1",
      lastMessageAt: new Date("2026-01-01T10:00:00Z"),
    });
    conversations.addChat({
      id: "new",
      deviceId: "d2",
      jid: null,
      type: "WHATSAPP_OFFICIAL",
      contactId: "c1",
      lastMessageAt: new Date("2026-02-01T10:00:00Z"),
      assignee: {
        type: "agent",
        id: "ag-1",
        key: "sdr",
        name: "SDR",
        color: 3,
      },
    });
    conversations.addChat({
      id: "never",
      deviceId: "d1",
      jid: "4@lid",
      contactId: "c1",
      lastMessageAt: null,
    });
    conversations.addChat({
      id: "gone",
      deviceId: "d1",
      jid: "2@lid",
      contactId: "c1",
      deletedAt: new Date(),
    });
    conversations.addChat({
      id: "other-person",
      deviceId: "d1",
      jid: "3@lid",
      contactId: "c2",
    });
    conversations.addChat({
      id: "other-account",
      accountId: "b",
      deviceId: "d9",
      jid: "5@lid",
      contactId: "c1",
    });
    return { sut: new ListContactChatsUseCase(conversations) };
  };

  it("lists the person's live chats of every device, the newest message first", async () => {
    const { sut } = setup();
    expect(await sut.execute({ accountId: "a", contactId: "c1" })).toEqual([
      {
        id: "new",
        deviceId: "d2",
        type: "WHATSAPP_OFFICIAL",
        lastMessageAt: "2026-02-01T10:00:00.000Z",
        assignee: { type: "agent", id: "ag-1", name: "SDR", color: 3 },
      },
      {
        id: "old",
        deviceId: "d1",
        type: "WHATSAPP",
        lastMessageAt: "2026-01-01T10:00:00.000Z",
        assignee: null,
      },
      {
        id: "never",
        deviceId: "d1",
        type: "WHATSAPP",
        lastMessageAt: null,
        assignee: null,
      },
    ]);
  });

  it("is bounded, and scoped to the account", async () => {
    const { sut } = setup();
    expect(
      await sut.execute({ accountId: "a", contactId: "c1", limit: 1 }),
    ).toMatchObject([{ id: "new" }]);
    expect(await sut.execute({ accountId: "b", contactId: "c2" })).toEqual([]);
    expect(await sut.execute({ accountId: "a", contactId: "nobody" })).toEqual(
      [],
    );
  });
});
