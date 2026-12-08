import { makeChat } from "@modules/conversations/test/chat.factory";
import { toAssigneeDTO } from "./chat.entity";

describe("Chat", () => {
  it("knows whether the other side has written", () => {
    expect(makeChat().hasWritten).toBe(true);
    expect(makeChat({ lastInboundAt: null }).hasWritten).toBe(false);
    // Nobody is "contacted first" in a group the number is already in.
    expect(makeChat({ jid: "1@g.us", lastInboundAt: null }).hasWritten).toBe(
      true,
    );
  });

  it("serializes without the device", () => {
    expect(makeChat({ name: "Ana", lastInboundAt: null }).toJSON()).toEqual({
      id: "chat-ana@lid",
      type: "WHATSAPP",
      jid: "ana@lid",
      phone: null,
      name: "Ana",
      username: null,
      contactId: null,
      isGroup: false,
      lastMessageAt: "2025-01-01T00:00:00.000Z",
      lastInboundAt: null,
      unreadCount: 0,
      windowClosesAt: null,
    });
  });

  it("an official one has no jid, and says when its window closes", () => {
    expect(
      makeChat({
        type: "WHATSAPP_OFFICIAL",
        jid: null,
        unreadCount: 2,
        windowClosesAt: new Date("2025-01-02"),
      }).toJSON(),
    ).toMatchObject({
      type: "WHATSAPP_OFFICIAL",
      jid: null,
      isGroup: false,
      unreadCount: 2,
      windowClosesAt: "2025-01-02T00:00:00.000Z",
    });
  });

  it("names the person's contact, which a group has not", () => {
    expect(makeChat({ contactId: "contact-1" }).toJSON().contactId).toBe(
      "contact-1",
    );
    expect(makeChat({ contactId: "contact-1" }).contactId).toBe("contact-1");
    expect(makeChat({ jid: "1@g.us" }).contactId).toBeNull();
  });

  it("is with nobody unless it says who", () => {
    expect(makeChat().assignee).toBeNull();
    const assignee = {
      type: "user",
      id: "user-1",
      name: "Ana",
      avatarRef: "avatar-09",
    } as const;
    expect(makeChat({ assignee }).assignee).toEqual(assignee);
  });

  it("shows a user assignee with its illustration", () => {
    expect(
      toAssigneeDTO({
        type: "user",
        id: "user-1",
        name: "Ana",
        avatarRef: "avatar-09",
      }),
    ).toEqual({
      type: "user",
      id: "user-1",
      name: "Ana",
      avatarRef: "avatar-09",
    });
  });

  it("shows an agent assignee without its key", () => {
    expect(toAssigneeDTO(null)).toBeNull();
    expect(
      toAssigneeDTO({
        type: "agent",
        id: "agent-1",
        key: "vendas",
        name: "Vendas",
        color: 3,
      }),
    ).toEqual({ type: "agent", id: "agent-1", name: "Vendas", color: 3 });
  });
});
