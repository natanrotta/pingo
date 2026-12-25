import {
  DeleteMessageArgsSchema,
  GetActionArgsSchema,
  GetChatArgsSchema,
  MAX_TRANSCRIPT_MESSAGES,
  TranscriptArgsSchema,
  HandoffToAgentArgsSchema,
  HandoffToUserArgsSchema,
  ListActionsArgsSchema,
  MCP_START_TYPES,
  MyWorkArgsSchema,
  ScheduleMessageArgsSchema,
  UpdateScheduledMessageArgsSchema,
  StartChatArgsSchema,
  GetUpdatesArgsSchema,
  InstagramInteractionsArgsSchema,
  InstagramReplyArgsSchema,
  ListChatsArgsSchema,
  SendArgsSchema,
} from "./mcp-tool.dto";

const key = { idempotencyKey: "12345678" };
const id = "3f1c2f0e-0000-4000-8000-000000000001";

describe("MCP tool arguments", () => {
  it("a text is the default, to a chat or to a phone in any mask", () => {
    expect(
      SendArgsSchema.parse({ to: "99@lid", text: "oi", ...key }),
    ).toMatchObject({ type: "text", to: "99@lid" });
    expect(
      SendArgsSchema.parse({ to: "+55 (11) 99999-0000", text: "oi", ...key })
        .to,
    ).toBe("5511999990000");
  });

  it("a chat's id is never taken as a phone", () => {
    const chatId = "12345678-0000-4000-8000-000000000001";
    expect(SendArgsSchema.parse({ to: chatId, text: "oi", ...key }).to).toBe(
      chatId,
    );
    for (const to of [id.slice(0, -1), `x${id}`, "5511999990000a"]) {
      expect(SendArgsSchema.safeParse({ to, text: "oi", ...key }).success).toBe(
        false,
      );
    }
  });

  it.each<[object, string]>([
    [{ to: "99@lid" }, "text"],
    [{ to: "99@lid", type: "image" }, "mediaId"],
    [
      { to: "99@lid", type: "image", mediaId: id, mediaUrl: "https://e.com/a" },
      "mediaId",
    ],
    [{ to: "99@lid", type: "reaction", emoji: "👍" }, "reactToMessageId"],
    [{ to: "99@lid", type: "reaction", reactToMessageId: id }, "emoji"],
  ])("%j needs %s", (args, field) => {
    const { error } = SendArgsSchema.safeParse({ ...args, ...key });
    expect(error?.issues.map((issue) => issue.path[0])).toContain(field);
  });

  it("an empty emoji removes a reaction", () => {
    expect(
      SendArgsSchema.safeParse({
        to: "99@lid",
        type: "reaction",
        emoji: "",
        reactToMessageId: id,
        ...key,
      }).success,
    ).toBe(true);
  });

  it("the heart needs nothing, and up to 13 buttons pass: each channel has its own limit", () => {
    expect(
      SendArgsSchema.safeParse({ to: id, type: "heart", ...key }).success,
    ).toBe(true);
    const buttons = (count: number) =>
      SendArgsSchema.safeParse({
        to: id,
        type: "buttons",
        text: "Qual?",
        buttons: Array.from({ length: count }, (_, index) => ({
          id: `b${index}`,
          title: `Opção ${index}`,
        })),
        ...key,
      }).success;
    expect(buttons(13)).toBe(true);
    expect(buttons(14)).toBe(false);
  });

  it.each([
    { to: "x@broadcast", text: "oi" },
    { to: "Ana", text: "oi" },
    { to: "99@lid", text: "x".repeat(4097) },
    { to: "99@lid", type: "image", mediaUrl: "file:///etc/passwd" },
    { to: "99@lid", type: "image", mediaId: "not-an-upload" },
    { to: "99@lid", text: "oi", idempotencyKey: "short" },
    { to: "99@lid", text: "oi", source: "dashboard" },
  ])("refuses %j", (args) => {
    expect(SendArgsSchema.safeParse({ ...key, ...args }).success).toBe(false);
  });

  it("reads have defaults and refuse what they do not know", () => {
    expect(ListChatsArgsSchema.parse({})).toEqual({
      filter: "all",
      limit: 50,
    });
    expect(GetUpdatesArgsSchema.parse({ cursor: 3 })).toMatchObject({
      cursor: 3,
      waitSeconds: 0,
    });
    expect(ListChatsArgsSchema.safeParse({ accountId: "b" }).success).toBe(
      false,
    );
  });
});

describe("chats_list arguments", () => {
  it.each([
    [{ filter: "unread" }],
    [{ filter: "groups", search: " ana " }],
    [{ from: "2026-01-01T00:00:00.000Z", to: "2026-01-31T00:00:00.000Z" }],
    [{ assignee: "me" }],
    [{ assignee: "user" }],
    [{ assignee: "none" }],
    [{ assignee: { agentId: id } }],
    [{ deviceId: id, cursor: "abc", limit: 1 }],
  ])("take %j", (args) => {
    expect(ListChatsArgsSchema.safeParse(args).success).toBe(true);
  });

  it.each([
    [{ filter: "mine" }],
    [{ assignee: "agent" }],
    [{ assignee: { agentId: "1" } }],
    [{ assignee: { agentId: id, accountId: "b" } }],
    [{ from: "yesterday" }],
    [{ limit: 0 }],
    [{ search: "" }],
  ])("refuse %j", (args) => {
    expect(ListChatsArgsSchema.safeParse(args).success).toBe(false);
  });
});

describe("the arguments of what is read of one chat", () => {
  it("a chat is named by its jid or its id", () => {
    expect(GetChatArgsSchema.parse({ chatJid: "ana@lid" })).toEqual({
      chatJid: "ana@lid",
    });
    expect(GetChatArgsSchema.safeParse({ chatJid: id }).success).toBe(true);
    expect(GetChatArgsSchema.safeParse({}).success).toBe(false);
    expect(
      GetChatArgsSchema.safeParse({ chatJid: "ana@lid", limit: 1 }).success,
    ).toBe(false);
  });

  it("a transcript is of the last 30 messages, and never of more than the limit", () => {
    expect(TranscriptArgsSchema.parse({ chatJid: "ana@lid" })).toEqual({
      chatJid: "ana@lid",
      limit: 30,
    });
    expect(
      TranscriptArgsSchema.safeParse({
        chatJid: "ana@lid",
        limit: MAX_TRANSCRIPT_MESSAGES,
      }).success,
    ).toBe(true);
    for (const limit of [0, MAX_TRANSCRIPT_MESSAGES + 1, 1.5]) {
      expect(
        TranscriptArgsSchema.safeParse({ chatJid: "ana@lid", limit }).success,
      ).toBe(false);
    }
  });
});

describe("a template in messages_send", () => {
  const template = { ...key, to: "5511999990000", type: "template" };

  it("needs its id, and takes its variables and the file of its header", () => {
    expect(SendArgsSchema.safeParse(template).success).toBe(false);
    expect(
      SendArgsSchema.parse({
        ...template,
        templateId: id,
        variables: { "body.1": "Ana" },
        mediaUrl: "https://example.com/a.png",
      }),
    ).toMatchObject({
      type: "template",
      templateId: id,
      variables: { "body.1": "Ana" },
    });
    expect(
      SendArgsSchema.safeParse({ ...template, templateId: id }).success,
    ).toBe(true);
  });

  it.each([
    ["two files", { mediaId: id, mediaUrl: "https://example.com/a.png" }],
    ["a variable that is not a text", { variables: { "body.1": 1 } }],
    ["an id that is not one", { templateId: "retorno" }],
  ])("refuses %s", (_name, extra) => {
    expect(
      SendArgsSchema.safeParse({ ...template, templateId: id, ...extra })
        .success,
    ).toBe(false);
  });

  it("is never a first message of chats_start", () => {
    expect(MCP_START_TYPES).not.toContain("template");
    expect(
      StartChatArgsSchema.safeParse({ ...template, templateId: id }).success,
    ).toBe(false);
  });
});

describe("messages_delete arguments", () => {
  it("name the message and the key of the request", () => {
    expect(DeleteMessageArgsSchema.parse({ messageId: id, ...key })).toEqual({
      messageId: id,
      ...key,
    });
    for (const args of [
      { messageId: id },
      { messageId: "m-1", ...key },
      { messageId: id, idempotencyKey: "short" },
      { messageId: id, ...key, scope: "me" },
    ]) {
      expect(DeleteMessageArgsSchema.safeParse(args).success).toBe(false);
    }
  });
});

describe("Instagram tool arguments", () => {
  const interactionId = "3f1c2f0e-0000-4000-8000-000000000002";

  it("an answer has the limits of its kind", () => {
    const parse = (kind: string, text: string) =>
      InstagramReplyArgsSchema.safeParse({
        interactionId,
        kind,
        text,
        idempotencyKey: "12345678",
      }).success;
    expect(parse("PUBLIC", "x".repeat(2200))).toBe(true);
    expect(parse("PRIVATE", "x".repeat(1001))).toBe(false);
    expect(parse("PRIVATE", " ")).toBe(false);
    expect(parse("OTHER", "oi")).toBe(false);
  });

  it("the list takes the device from the token, not from the body", () => {
    expect(InstagramInteractionsArgsSchema.parse({})).toEqual({ limit: 50 });
    expect(
      InstagramInteractionsArgsSchema.safeParse({ accountId: "x" }).success,
    ).toBe(false);
  });
});

describe("chats_start arguments", () => {
  it("take a phone in any mask, and a text by default", () => {
    expect(
      StartChatArgsSchema.parse({
        to: "+55 (11) 99999-0000",
        text: "oi",
        ...key,
      }),
    ).toMatchObject({ to: "5511999990000", type: "text" });
  });

  it("check each type as a send does", () => {
    expect(
      StartChatArgsSchema.safeParse({ to: "5511999990000", ...key }).success,
    ).toBe(false);
    expect(
      StartChatArgsSchema.safeParse({
        to: "5511999990000",
        type: "image",
        mediaUrl: "https://e.com/a.png",
        ...key,
      }).success,
    ).toBe(true);
  });

  it.each([
    { to: "99@lid", text: "oi" },
    { to: id, text: "oi" },
    {
      to: "5511999990000",
      type: "reaction",
      emoji: "👍",
      reactToMessageId: id,
    },
    { to: "5511999990000", text: "oi", lastMessageId: id },
    { to: "5511999990000", text: "oi", replyToMessageId: id },
  ])("refuse %j: there is no chat yet", (args) => {
    expect(StartChatArgsSchema.safeParse({ ...args, ...key }).success).toBe(
      false,
    );
    expect(MCP_START_TYPES).not.toContain("reaction");
  });
});

describe("chats_handoff arguments", () => {
  it("to the user needs a reason", () => {
    expect(
      HandoffToUserArgsSchema.parse({
        chatJid: "99@lid",
        to: "user",
        reason: " Pediu um humano ",
      }),
    ).toEqual({ chatJid: "99@lid", to: "user", reason: "Pediu um humano" });
    for (const reason of [undefined, " ", "x".repeat(501)]) {
      expect(
        HandoffToUserArgsSchema.safeParse({
          chatJid: "99@lid",
          to: "user",
          reason,
        }).success,
      ).toBe(false);
    }
  });

  it("to an agent names it by its id, and nothing else", () => {
    expect(
      HandoffToAgentArgsSchema.safeParse({ chatJid: id, to: { agentId: id } })
        .success,
    ).toBe(true);
    for (const to of [
      "user",
      "sdr-bot",
      { agentId: "sdr-bot" },
      { agentId: id, userId: id },
    ]) {
      expect(
        HandoffToAgentArgsSchema.safeParse({ chatJid: "99@lid", to }).success,
      ).toBe(false);
    }
  });
});

describe("the arguments of what an agent reads of its work", () => {
  it("an action is read by its id", () => {
    expect(GetActionArgsSchema.parse({ actionId: id })).toEqual({
      actionId: id,
    });
    expect(GetActionArgsSchema.safeParse({}).success).toBe(false);
    expect(GetActionArgsSchema.safeParse({ actionId: "1" }).success).toBe(
      false,
    );
  });

  it("the list is of what is settled by default, 20 at a time", () => {
    expect(ListActionsArgsSchema.parse({})).toEqual({ open: false, limit: 20 });
    expect(
      ListActionsArgsSchema.parse({
        open: true,
        statuses: ["pending"],
        limit: 50,
      }),
    ).toMatchObject({ open: true, statuses: ["pending"] });
    for (const args of [
      { limit: 51 },
      { statuses: ["done"] },
      { statuses: [] },
      { agentIds: [id] },
    ]) {
      expect(ListActionsArgsSchema.safeParse(args).success).toBe(false);
    }
  });

  it("my_work takes nothing", () => {
    expect(MyWorkArgsSchema.parse({})).toEqual({});
    expect(MyWorkArgsSchema.safeParse({ agentId: id }).success).toBe(false);
  });
});

describe("the scheduled messages' arguments", () => {
  const scheduledMessageId = "3f1c2f0e-0000-4000-8000-000000000001";
  const scheduledAt = "2027-01-05T09:00:00-03:00";

  it("an answer calls it off by default; the time has its offset", () => {
    const args = { chatJid: "ana@lid", text: " Oi ", scheduledAt };
    expect(ScheduleMessageArgsSchema.parse(args)).toEqual({
      chatJid: "ana@lid",
      text: "Oi",
      scheduledAt: new Date(scheduledAt),
      cancelOnReply: true,
    });
    for (const wrong of [
      { scheduledAt: "2027-01-05T09:00:00" },
      { text: " " },
      { text: "a".repeat(4097) },
      { agentId: scheduledMessageId },
    ]) {
      expect(
        ScheduleMessageArgsSchema.safeParse({ ...args, ...wrong }).success,
      ).toBe(false);
    }
  });

  it("a change says what changes", () => {
    const parse = (args: object) =>
      UpdateScheduledMessageArgsSchema.safeParse({
        scheduledMessageId,
        ...args,
      }).success;
    expect(parse({})).toBe(false);
    expect(parse({ cancelOnReply: false })).toBe(true);
    expect(parse({ scheduledAt })).toBe(true);
  });
});
