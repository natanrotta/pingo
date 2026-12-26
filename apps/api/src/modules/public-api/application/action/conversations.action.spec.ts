import { FindWorkCallUseCase } from "@modules/ai-actions/application/use-case/actions";
import { givenWork } from "@modules/ai-actions/test/mock-agent-works.repository";
import { CHANNEL_CAPABILITIES, type DeviceType } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ApiAccess } from "@modules/account/domain/entity/api-token.entity";
import {
  OpenHandoffUseCase,
  RunAgentActionUseCase,
} from "@modules/ai-actions/application/use-case/actions";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import { setupActions } from "@modules/ai-actions/test/actions-harness";
import { makeAgent } from "@modules/ai-actions/test/agent.factory";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import { ChannelRegistry } from "@modules/conversations/application/service/channel-registry.service";
import {
  DeleteMessageUseCase,
  MarkChannelChatReadUseCase,
  SendChannelMessageUseCase,
} from "@modules/conversations/application/use-case/channel-messages";
import {
  AssignChatUseCase,
  ClaimChatForAgentUseCase,
} from "@modules/conversations/application/use-case/conversations";
import { chatIdOf } from "@modules/conversations/test/chat.factory";
import { InMemoryConversationsRepository } from "@modules/conversations/test/in-memory-conversations.repository";
import { ListDevicesUseCase } from "@modules/devices/application/use-case/devices";
import {
  makeDevice,
  makeOfficialDevice,
} from "@modules/devices/test/device.factory";
import {
  GetInstagramInteractionUseCase,
  ReplyInstagramInteractionUseCase,
} from "@modules/instagram/application/use-case/interactions";
import { AccountLanguageService } from "@modules/public-api/application/service/account-language.service";
import type { ToolContent } from "@modules/public-api/application/service/tool-answer";
import { ListAccountTemplatesUseCase } from "@modules/whatsapp-official/application/use-case/templates";
import { DismissWaitingChatUseCase } from "@modules/replies/application/use-case/replies";
import { ErrorCodes } from "@shared/error/error-codes";
import { mockLoggerProvider } from "@test/mocks";
import { runApprovedAction, toTool } from "./agent-action";
import { CONVERSATIONS_ACTIONS } from "./conversations.action";

const instances = vi.hoisted(() => new Map<unknown, unknown>());

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: {
    resolve: (key: unknown) => {
      if (!instances.has(key))
        throw new Error(`not registered: ${String(key)}`);
      return instances.get(key);
    },
  },
}));

const ACCOUNT = "account-1";
const D1 = "3f1c2f0e-0000-4000-8000-000000000001";
const MESSAGE = "3f1c2f0e-0000-4000-8000-000000000009";
const OTHER_AGENT = "3f1c2f0e-0000-4000-8000-0000000000a2";
const INTERACTION = "3f1c2f0e-0000-4000-8000-0000000000c1";
const key = { idempotencyKey: "12345678" };

describe("CONVERSATIONS_ACTIONS", () => {
  const access: ApiAccess = {
    tokenId: "token-1",
    accountId: ACCOUNT,
    agentAccess: "all",
    agentIds: [],
  };
  const { signal } = new AbortController();
  const tools = CONVERSATIONS_ACTIONS.map(toTool);

  const listDevices = vi.fn();
  const send = vi.fn();
  const markRead = vi.fn();
  const dismiss = vi.fn();
  const reply = vi.fn();
  const interaction = vi.fn();
  const assign = vi.fn();
  const remove = vi.fn();
  const templates = vi.fn();
  const logger = mockLoggerProvider();
  let conversations: InMemoryConversationsRepository;
  let agents: InMemoryAgentsRepository;
  let harness: ReturnType<typeof setupActions>;

  const call = async (
    name: string,
    args: unknown,
    agent: Agent | null = makeAgent(),
  ): Promise<Record<string, unknown>> => {
    const content: ToolContent[] = await tools
      .find((tool) => tool.name === name)!
      .run(args, { access, agent, signal });
    const text = content[0]!.type === "text" ? content[0]!.text : "";
    // A result comes fenced, as data; what the server says comes plain.
    const json = text.split("\n").find((line) => /^[{[]/.test(line))!;
    return JSON.parse(json) as Record<string, unknown>;
  };
  /** The history, as the dashboard reads a line of it. */
  const history = () =>
    harness.actions.rows.map(({ targetType, targetLabel, ...row }) => ({
      ...row,
      target: targetType ? { type: targetType, label: targetLabel } : null,
    }));
  const last = () => history().at(-1)!;

  beforeEach(() => {
    vi.clearAllMocks();
    instances.clear();
    conversations = new InMemoryConversationsRepository(ACCOUNT);
    agents = new InMemoryAgentsRepository();
    harness = setupActions();
    listDevices.mockResolvedValue([makeDevice({ id: D1 }).toJSON()]);
    send.mockResolvedValue({ messageId: "m-1", status: "PENDING" });
    instances
      .set(ListDevicesUseCase, { execute: listDevices })
      .set(DI_TOKENS.ConversationsRepository, conversations)
      .set(DI_TOKENS.AgentsRepository, agents)
      .set(DI_TOKENS.LoggerProvider, logger)
      .set(ChannelRegistry, {
        capabilities: (type: DeviceType) => CHANNEL_CAPABILITIES[type],
      })
      .set(AccountLanguageService, {
        translator: async () => (name: string, params?: object) =>
          params ? `${name} ${JSON.stringify(params)}` : name,
      })
      .set(RunAgentActionUseCase, harness.run)
      .set(FindWorkCallUseCase, harness.findWorkCall)
      .set(OpenHandoffUseCase, harness.handoff)
      .set(SendChannelMessageUseCase, { execute: send })
      .set(MarkChannelChatReadUseCase, { execute: markRead })
      .set(DismissWaitingChatUseCase, { execute: dismiss })
      .set(GetInstagramInteractionUseCase, { execute: interaction })
      .set(ReplyInstagramInteractionUseCase, { execute: reply })
      .set(AssignChatUseCase, { execute: assign })
      .set(DeleteMessageUseCase, { execute: remove })
      .set(ListAccountTemplatesUseCase, { execute: templates })
      .set(
        ClaimChatForAgentUseCase,
        new ClaimChatForAgentUseCase(conversations),
      );
  });

  it("are the seven writes of the conversations, each with a reason", () => {
    expect(tools.map(({ name, readOnly }) => [name, readOnly])).toEqual([
      ["messages_send", false],
      ["messages_delete", false],
      ["chats_start", false],
      ["chats_mark_read", false],
      ["chats_dismiss", false],
      ["instagram_reply", false],
      ["chats_handoff", false],
    ]);
    for (const tool of tools) {
      expect(tool.inputSchema.properties).toHaveProperty("reason");
      expect(tool.inputSchema.properties).toHaveProperty("deviceId");
      expect(tool.inputSchema.additionalProperties).toBe(false);
      for (const field of tool.inputSchema.required ?? []) {
        expect(tool.inputSchema.properties).toHaveProperty(field);
      }
    }
  });

  it("need the agent of the connection", async () => {
    for (const tool of tools) {
      await expect(
        tool.run(
          { chatJid: "ana@lid", to: "user", reason: "x" },
          { access, agent: null, signal },
        ),
      ).rejects.toMatchObject({ code: ErrorCodes.AGENT_REQUIRED });
    }
    expect(history()).toEqual([]);
  });

  describe("for a work of the queue", () => {
    const workId = "0b0f1c1e-6f0a-4c55-9d3e-3f1a1e6f7a11";
    beforeEach(() => {
      harness.works.findById.mockResolvedValue(givenWork(workId));
      conversations.addChat({
        deviceId: D1,
        jid: "ana@lid",
        name: "Ana",
        id: chatIdOf("ana@lid"),
      });
    });

    it("sends the same message once, whatever the key of each try", async () => {
      const message = { to: "ana@lid", text: "Olá", workId };
      await call("messages_send", { ...message, idempotencyKey: "first-try" });
      await call("messages_send", { ...message, idempotencyKey: "second-try" });
      expect(send).toHaveBeenCalledTimes(1);
      await call("messages_send", { ...message, ...key, text: "Tudo bem?" });
      expect(send).toHaveBeenCalledTimes(2);
    });

    it("passes the chat on once, even after the user gave it back", async () => {
      const handoff = {
        chatJid: "ana@lid",
        to: "user",
        reason: "Pediu um humano",
        workId,
      };
      const first = await call("chats_handoff", handoff);
      expect(last()).toMatchObject({ workId, status: "handoff_open" });
      harness.actions.rows[0]!.status = "handoff_closed";

      expect(await call("chats_handoff", handoff)).toEqual({
        status: "handoff_closed",
        actionId: first["actionId"],
        message: "work.handoff",
      });
      expect(history()).toHaveLength(1);
      expect(harness.noticed).toHaveBeenCalledTimes(1);
    });
  });

  describe("messages_send", () => {
    it("answers in a chat that exists, at once, as the agent", async () => {
      conversations.addChat({ deviceId: D1, jid: "ana@lid", name: "Ana" });

      const sent = await call("messages_send", {
        to: "ana@lid",
        text: "Olá, Ana",
        lastMessageId: MESSAGE,
        reason: "Respondendo a dúvida",
        ...key,
      });

      expect(sent).toEqual({ messageId: "m-1", status: "PENDING" });
      expect(send).toHaveBeenCalledExactlyOnceWith({
        accountId: ACCOUNT,
        deviceId: D1,
        to: { key: "ana@lid" },
        message: { type: "text", text: "Olá, Ana" },
        replyToMessageId: undefined,
        lastMessageId: MESSAGE,
        source: "mcp",
        allowedRecipients: [],
        recipientRule: "anyone",
        allowMediaUrls: true,
        sentByAgentId: "agent-1",
        ...key,
      });
      expect(last()).toMatchObject({
        kind: "send_message",
        mode: "direct",
        status: "executed",
        title: "conversations.titles.send_message",
        summary: "Olá, Ana",
        reason: "Respondendo a dúvida",
        chatId: chatIdOf("ana@lid"),
        target: { type: "chat", label: "Ana" },
        body: { version: 1, blocks: [{ type: "message", text: "Olá, Ana" }] },
      });
      // The runner made the chat the agent's before it wrote.
      expect(harness.work.chats.get(chatIdOf("ana@lid"))).toEqual({
        type: "agent",
        agentId: "agent-1",
      });
    });

    it.each<[string, object, string, object]>([
      [
        "a reaction",
        {
          to: "ana@lid",
          type: "reaction",
          emoji: "👍",
          reactToMessageId: MESSAGE,
        },
        "react",
        { summary: "👍" },
      ],
      [
        "a removed reaction",
        {
          to: "ana@lid",
          type: "reaction",
          emoji: "",
          reactToMessageId: MESSAGE,
        },
        "react",
        { summary: "conversations.reactionRemoved" },
      ],
      [
        "a message in a group",
        { to: "team@g.us", text: "Bom dia" },
        "send_group_message",
        { chatId: chatIdOf("team@g.us") },
      ],
      [
        "a message in a group the number has no chat of yet",
        { to: "new@g.us", text: "Bom dia" },
        "send_group_message",
        { chatId: null, target: { type: "chat", label: "new@g.us" } },
      ],
      [
        "a file with a caption",
        {
          to: "ana@lid",
          type: "document",
          mediaUrl: "https://e.com/a.pdf",
          fileName: "a.pdf",
          text: "veja",
        },
        "send_message",
        {
          summary: "veja",
          body: {
            version: 1,
            blocks: [
              {
                type: "fields",
                items: [
                  {
                    label: "conversations.fields.type",
                    value: "conversations.types.document",
                  },
                  { label: "conversations.fields.file", value: "a.pdf" },
                ],
              },
              { type: "message", text: "veja" },
            ],
          },
        },
      ],
      [
        "a file with no text",
        { to: "ana@lid", type: "image", mediaUrl: "https://e.com/a.png" },
        "send_message",
        { summary: "conversations.types.image" },
      ],
    ])("%s is the action %s", async (_what, args, kind, described) => {
      conversations.addChat({ deviceId: D1, jid: "ana@lid" });
      conversations.addChat({ deviceId: D1, jid: "team@g.us" });

      await call("messages_send", { ...args, ...key });

      expect(last()).toMatchObject({ kind, status: "executed", ...described });
      expect(send).toHaveBeenCalledTimes(1);
    });

    it("to a phone nobody talked to is starting a chat, which waits for the user by default", async () => {
      const args = { to: "+55 11 99999-0000", text: "Olá", ...key };

      const answer = await call("messages_send", args);

      expect(answer).toEqual({
        status: "pending_approval",
        actionId: last().id,
        message: "pending.answer",
      });
      expect(send).not.toHaveBeenCalled();
      expect(last()).toMatchObject({
        kind: "start_chat",
        mode: "approval",
        status: "pending",
        chatId: null,
        target: { type: "chat", label: "5511999990000" },
        args: { tool: "messages_send", args },
      });

      // Asked again while it waits: the same pending action, nothing new.
      expect((await call("messages_send", args))["actionId"]).toBe(last().id);
      expect(history()).toHaveLength(1);
    });

    it("a phone the number already talked to is an answer", async () => {
      conversations.addChat({
        deviceId: D1,
        jid: "ana@lid",
        phone: "5511999990000",
      });

      await call("messages_send", { to: "5511999990000", text: "oi", ...key });

      expect(last()).toMatchObject({
        kind: "send_message",
        chatId: chatIdOf("ana@lid"),
      });
    });

    it("the chat an agent starts becomes its own, after the send", async () => {
      const starter = makeAgent({ policy: { start_chat: "direct" } });
      send.mockImplementation(async () => {
        conversations.addChat({
          deviceId: D1,
          jid: "new@lid",
          phone: "5511999990000",
          lastInboundAt: null,
        });
        return { messageId: "m-1", status: "PENDING" };
      });

      await call(
        "messages_send",
        { to: "5511999990000", text: "Olá", ...key },
        starter,
      );

      expect(last()).toMatchObject({ kind: "start_chat", status: "executed" });
      expect(conversations.assigneeOf(chatIdOf("new@lid"))).toMatchObject({
        type: "agent",
        id: "agent-1",
      });
    });

    it("a chat that could not be claimed afterwards does not fail the send", async () => {
      const starter = makeAgent({ policy: { start_chat: "direct" } });
      send.mockResolvedValue({ messageId: "m-1", chatId: "gone" });

      await expect(
        call(
          "messages_send",
          { to: "5511999990000", text: "Olá", ...key },
          starter,
        ),
      ).resolves.toMatchObject({ messageId: "m-1" });

      expect(last()).toMatchObject({ status: "executed" });
      expect(logger.warn).toHaveBeenCalledTimes(1);
    });

    it("is refused and recorded when the policy blocks it", async () => {
      conversations.addChat({ deviceId: D1, jid: "ana@lid" });
      const blocked = makeAgent({ policy: { send_message: "blocked" } });

      await expect(
        call("messages_send", { to: "ana@lid", text: "oi", ...key }, blocked),
      ).rejects.toMatchObject({ code: ErrorCodes.AGENT_ACTION_BLOCKED });

      expect(send).not.toHaveBeenCalled();
      expect(last()).toMatchObject({ kind: "send_message", status: "blocked" });
      // Only what it blocks: a reaction in the same chat still goes.
      await call(
        "messages_send",
        {
          to: "ana@lid",
          type: "reaction",
          emoji: "👍",
          reactToMessageId: MESSAGE,
          ...key,
        },
        blocked,
      );
      expect(send).toHaveBeenCalledTimes(1);
    });

    it("is refused in a chat that is with somebody else", async () => {
      conversations.addChat({ deviceId: D1, jid: "ana@lid" });
      harness.work.chats.set(chatIdOf("ana@lid"), {
        type: "user",
        userId: "user-1",
      });

      await expect(
        call("messages_send", { to: "ana@lid", text: "oi", ...key }),
      ).rejects.toMatchObject({ code: ErrorCodes.AGENT_NOT_ASSIGNEE });

      expect(send).not.toHaveBeenCalled();
      expect(last()).toMatchObject({ status: "blocked" });
    });

    it("a send that fails is recorded as failed, with its reason", async () => {
      conversations.addChat({ deviceId: D1, jid: "ana@lid" });
      send.mockRejectedValue(new Error("window closed"));

      await expect(
        call("messages_send", { to: "ana@lid", text: "oi", ...key }),
      ).rejects.toThrow("window closed");

      expect(last()).toMatchObject({
        status: "failed",
        error: "window closed",
      });
    });

    it("records nothing for a call it does not understand", async () => {
      await expect(
        call("messages_send", { to: "ana@lid", ...key }),
      ).rejects.toMatchObject({ name: "ZodError" });
      listDevices.mockResolvedValue([]);
      await expect(
        call("messages_send", { to: "ana@lid", text: "oi", ...key }),
      ).rejects.toMatchObject({ code: ErrorCodes.DEVICE_NOT_FOUND });
      expect(history()).toEqual([]);
    });

    it("an approved start runs as it was asked, and no longer as another action", async () => {
      const args = { to: "5511999990000", text: "Olá", ...key };
      await call("messages_send", args);
      const approved = {
        accountId: ACCOUNT,
        agentId: "agent-1",
        kind: "start_chat" as const,
        args: last().args,
        origin: {
          actor: { type: "agent" as const, agentId: "agent-1" },
          source: "mcp" as const,
        },
      };

      await runApprovedAction(CONVERSATIONS_ACTIONS, approved as never);
      expect(send).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          to: { key: "5511999990000" },
          sentByAgentId: "agent-1",
        }),
      );

      // The person wrote meanwhile: it is an answer now, not what was approved.
      conversations.addChat({
        deviceId: D1,
        jid: "ana@lid",
        phone: "5511999990000",
      });
      await expect(
        runApprovedAction(CONVERSATIONS_ACTIONS, approved as never),
      ).rejects.toMatchObject({ code: ErrorCodes.BAD_REQUEST });
      expect(send).toHaveBeenCalledTimes(1);
    });
  });

  describe("a template", () => {
    const TEMPLATE = "3f1c2f0e-0000-4000-8000-0000000000e1";
    const args = {
      to: "5511999990000",
      type: "template",
      templateId: TEMPLATE,
      variables: { "body.1": "Ana", "body.2": "amanhã" },
      mediaUrl: "https://example.com/capa.png",
      reason: "Retomando o contato",
      ...key,
    };

    beforeEach(() => {
      listDevices.mockResolvedValue([makeOfficialDevice({ id: D1 }).toJSON()]);
      templates.mockResolvedValue({
        templates: [
          {
            id: TEMPLATE,
            name: "retorno",
            language: "pt_BR",
            body: "Olá {{1}}, falamos {{2}}? {{3}}",
            variables: [
              { key: "body.1", label: "1" },
              { key: "body.2", label: "2" },
              { key: "body.3", label: "3" },
            ],
          },
        ],
      });
    });

    it("waits for the user by default, showing its name and what fills it", async () => {
      const asked = await call("messages_send", args);

      expect(asked).toMatchObject({ status: "pending_approval" });
      expect(send).not.toHaveBeenCalled();
      expect(templates).toHaveBeenCalledWith(ACCOUNT, D1);
      expect(last()).toMatchObject({
        kind: "send_wa_template",
        mode: "approval",
        status: "pending",
        title: "conversations.titles.send_wa_template",
        summary: "retorno (pt_BR)",
        body: {
          version: 1,
          blocks: [
            {
              type: "fields",
              items: [
                {
                  label: "conversations.fields.template",
                  value: "retorno (pt_BR)",
                },
                { label: "{{1}}", value: "Ana" },
                { label: "{{2}}", value: "amanhã" },
              ],
            },
            { type: "message", text: "Olá Ana, falamos amanhã? {{3}}" },
          ],
        },
      });
    });

    it("goes as a template when the policy lets it, in a chat or to a phone", async () => {
      const agent = makeAgent({ policy: { send_wa_template: "direct" } });
      conversations.addChat({
        deviceId: D1,
        jid: "5511888880000",
        phone: "5511888880000",
      });

      await call("messages_send", args, agent);
      await call(
        "messages_send",
        { ...args, to: "5511888880000", idempotencyKey: "87654321" },
        agent,
      );

      expect(send).toHaveBeenCalledTimes(2);
      expect(send).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          to: { key: "5511999990000" },
          message: {
            type: "template",
            templateId: TEMPLATE,
            variables: { "body.1": "Ana", "body.2": "amanhã" },
            headerMedia: { url: "https://example.com/capa.png" },
          },
          sentByAgentId: "agent-1",
        }),
      );
      expect(history().map(({ kind, status }) => [kind, status])).toEqual([
        ["send_wa_template", "executed"],
        ["send_wa_template", "executed"],
      ]);
    });

    it("names a template it does not find by its id", async () => {
      templates.mockResolvedValue({ templates: [] });
      await call("messages_send", { ...args, variables: undefined });
      expect(last()).toMatchObject({ summary: TEMPLATE });
      expect(last().body).toMatchObject({
        blocks: [
          {
            type: "fields",
            items: [
              { label: "conversations.fields.template", value: TEMPLATE },
            ],
          },
        ],
      });
    });
  });

  describe("messages_delete", () => {
    const args = { messageId: MESSAGE, reason: "Mandei errado", ...key };

    it("is its own action, waiting for the user by default", async () => {
      conversations.addChat({ deviceId: D1, jid: "ana@lid", name: "Ana" });
      conversations.addMessage({
        id: MESSAGE,
        deviceId: D1,
        chatJid: "ana@lid",
        chatId: chatIdOf("ana@lid"),
        fromMe: true,
        content: { text: "Preço errado" },
      });

      expect(await call("messages_delete", args)).toMatchObject({
        status: "pending_approval",
      });
      expect(remove).not.toHaveBeenCalled();
      expect(last()).toMatchObject({
        kind: "delete_message",
        mode: "approval",
        status: "pending",
        title: "conversations.titles.delete_message",
        summary: "Preço errado",
        target: { type: "chat", label: "Ana" },
        body: {
          version: 1,
          blocks: [{ type: "message", text: "Preço errado" }],
        },
      });
    });

    it("deletes for everybody when the policy lets it", async () => {
      conversations.addChat({ deviceId: D1, jid: "ana@lid", name: "Ana" });
      conversations.addMessage({
        id: MESSAGE,
        deviceId: D1,
        chatJid: "ana@lid",
        chatId: chatIdOf("ana@lid"),
        fromMe: true,
      });
      remove.mockResolvedValue({ status: "PENDING" });

      await call(
        "messages_delete",
        args,
        makeAgent({ policy: { delete_message: "direct" } }),
      );

      expect(remove).toHaveBeenCalledExactlyOnceWith({
        accountId: ACCOUNT,
        deviceId: D1,
        messageId: MESSAGE,
        scope: "everyone",
        recipientRule: "anyone",
        source: "mcp",
        ...key,
      });
      expect(last()).toMatchObject({
        kind: "delete_message",
        status: "executed",
      });
    });

    it("refuses a message that does not exist", async () => {
      await expect(call("messages_delete", args)).rejects.toMatchObject({
        code: ErrorCodes.MESSAGE_NOT_FOUND,
      });
      expect(history()).toEqual([]);
    });
  });

  describe("chats_start", () => {
    it("is always the action of starting a chat", async () => {
      const answer = await call("chats_start", {
        to: "+55 (11) 99999-0000",
        text: "Olá",
        reason: "Lead novo",
        ...key,
      });

      expect(answer["status"]).toBe("pending_approval");
      expect(last()).toMatchObject({
        kind: "start_chat",
        status: "pending",
        reason: "Lead novo",
        title: "conversations.titles.start_chat",
        target: { type: "chat", label: "5511999990000" },
      });
    });

    it("sends at once when the policy lets it, and takes the new chat", async () => {
      const starter = makeAgent({ policy: { start_chat: "direct" } });
      send.mockImplementation(async () => {
        conversations.addChat({ deviceId: D1, jid: "new@lid" });
        return { messageId: "m-1", chatId: chatIdOf("new@lid") };
      });

      await call(
        "chats_start",
        { to: "5511999990000", text: "Olá", ...key },
        starter,
      );

      expect(send).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          to: { key: "5511999990000" },
          message: { type: "text", text: "Olá" },
          sentByAgentId: "agent-1",
        }),
      );
      expect(conversations.assigneeOf(chatIdOf("new@lid"))).toMatchObject({
        id: "agent-1",
      });
    });

    it("refuses a phone that already has a chat, pointing to messages_send", async () => {
      conversations.addChat({
        deviceId: D1,
        jid: "ana@lid",
        phone: "5511999990000",
      });

      await expect(
        call("chats_start", { to: "5511999990000", text: "Olá", ...key }),
      ).rejects.toMatchObject({
        statusCode: 400,
        message: expect.stringContaining("messages_send"),
      });
      expect(history()).toEqual([]);
    });

    it("takes a phone only, and nothing of a chat that does not exist yet", async () => {
      for (const args of [
        { to: "ana@lid", text: "Olá" },
        { to: "5511999990000", text: "Olá", lastMessageId: MESSAGE },
        { to: "5511999990000", type: "reaction", emoji: "👍" },
      ]) {
        await expect(
          call("chats_start", { ...args, ...key }),
        ).rejects.toMatchObject({ name: "ZodError" });
      }
    });
  });

  it("chats_mark_read marks the chat as read, as its own action", async () => {
    conversations.addChat({ deviceId: D1, jid: "ana@lid", name: "Ana" });
    markRead.mockResolvedValue({ marked: 2 });

    expect(await call("chats_mark_read", { chatJid: "ana@lid" })).toEqual({
      marked: 2,
    });

    expect(markRead).toHaveBeenCalledExactlyOnceWith(
      ACCOUNT,
      D1,
      { key: "ana@lid" },
      { allowedRecipients: [], recipientRule: "anyone" },
    );
    expect(last()).toMatchObject({
      kind: "mark_read",
      status: "executed",
      chatId: chatIdOf("ana@lid"),
      target: { type: "chat", label: "Ana" },
    });
  });

  it("chats_dismiss takes the chat off the waiting list, as its own action", async () => {
    conversations.addChat({ deviceId: D1, jid: "ana@lid" });
    dismiss.mockResolvedValue({ dismissed: 1 });

    await call("chats_dismiss", { chatJid: "ana@lid", lastMessageId: MESSAGE });

    expect(dismiss).toHaveBeenCalledExactlyOnceWith(
      ACCOUNT,
      D1,
      { chatJid: "ana@lid", lastMessageId: MESSAGE },
      [],
    );
    expect(last()).toMatchObject({
      kind: "dismiss_waiting",
      status: "executed",
      chatId: chatIdOf("ana@lid"),
    });
  });

  it("instagram_reply answers a comment, in the chat of who wrote it", async () => {
    interaction.mockResolvedValue({ chatId: "chat-ig", username: "ana" });
    reply.mockResolvedValue({ id: INTERACTION });

    await call("instagram_reply", {
      interactionId: INTERACTION,
      kind: "PUBLIC",
      text: "Obrigado!",
      ...key,
    });

    expect(interaction).toHaveBeenCalledWith(ACCOUNT, D1, INTERACTION);
    expect(reply).toHaveBeenCalledExactlyOnceWith({
      accountId: ACCOUNT,
      deviceId: D1,
      interactionId: INTERACTION,
      reply: { kind: "PUBLIC", text: "Obrigado!" },
      source: "mcp",
      allowedRecipients: [],
      sentByAgentId: "agent-1",
      ...key,
    });
    expect(last()).toMatchObject({
      kind: "instagram_reply",
      status: "executed",
      chatId: "chat-ig",
      summary: "Obrigado!",
      target: { type: "chat", label: "@ana" },
    });
  });

  describe("chats_handoff", () => {
    beforeEach(() => {
      conversations.addChat({ deviceId: D1, jid: "ana@lid", name: "Ana" });
    });

    it("to the user opens a handoff, whatever the policy says", async () => {
      const blocked = makeAgent({ policy: { chat_owner: "blocked" } });
      const args = { chatJid: "ana@lid", to: "user" };

      const answer = await call(
        "chats_handoff",
        { ...args, reason: "Pediu um humano" },
        blocked,
      );

      expect(answer).toEqual({
        status: "handoff_open",
        actionId: last().id,
        message: "conversations.handoffAnswer",
      });
      expect(last()).toMatchObject({
        kind: "handoff",
        mode: "handoff",
        status: "handoff_open",
        title: "conversations.titles.handoff",
        reason: "Pediu um humano",
        chatId: chatIdOf("ana@lid"),
        target: { type: "chat", label: "Ana" },
        args: { tool: "chats_handoff", args },
      });
      expect(assign).not.toHaveBeenCalled();

      // Asked again: the same handoff.
      await call(
        "chats_handoff",
        { ...args, reason: "Pediu um humano" },
        blocked,
      );
      expect(history()).toHaveLength(1);
    });

    it("to the user needs a reason, a chat that exists and one that is the agent's", async () => {
      await expect(
        call("chats_handoff", { chatJid: "ana@lid", to: "user" }),
      ).rejects.toMatchObject({ name: "ZodError" });
      await expect(
        call("chats_handoff", { chatJid: "bia@lid", to: "user", reason: "x" }),
      ).rejects.toMatchObject({ code: ErrorCodes.CHAT_NOT_FOUND });
      harness.work.chats.set(chatIdOf("ana@lid"), {
        type: "user",
        userId: "user-1",
      });
      await expect(
        call("chats_handoff", { chatJid: "ana@lid", to: "user", reason: "x" }),
      ).rejects.toMatchObject({ code: ErrorCodes.AGENT_NOT_ASSIGNEE });
      expect(history()).toEqual([]);
    });

    it("to another agent is the action of the policy, done as the agent", async () => {
      agents.seed({ id: OTHER_AGENT, accountId: ACCOUNT, name: "Suporte" });
      assign.mockResolvedValue({ type: "agent", id: OTHER_AGENT });

      const answer = await call("chats_handoff", {
        chatJid: "ana@lid",
        to: { agentId: OTHER_AGENT },
        reason: "Assunto de suporte",
      });

      expect(answer).toEqual({
        chatId: chatIdOf("ana@lid"),
        assignee: { type: "agent", id: OTHER_AGENT },
      });
      expect(assign).toHaveBeenCalledExactlyOnceWith({
        accountId: ACCOUNT,
        chatId: chatIdOf("ana@lid"),
        assignee: { type: "agent", agentId: OTHER_AGENT },
        origin: expect.objectContaining({
          actor: { type: "agent", agentId: "agent-1" },
          aiActionId: last().id,
        }),
      });
      expect(last()).toMatchObject({
        kind: "chat_owner",
        mode: "direct",
        status: "executed",
        title: 'conversations.titles.chat_owner {"agent":"Suporte"}',
        chatId: chatIdOf("ana@lid"),
      });
    });

    it("to another agent follows the policy: blocked, or waiting for the user", async () => {
      agents.seed({ id: OTHER_AGENT, accountId: ACCOUNT });
      const args = { chatJid: "ana@lid", to: { agentId: OTHER_AGENT } };

      await expect(
        call(
          "chats_handoff",
          args,
          makeAgent({ policy: { chat_owner: "blocked" } }),
        ),
      ).rejects.toMatchObject({ code: ErrorCodes.AGENT_ACTION_BLOCKED });
      const answer = await call(
        "chats_handoff",
        args,
        makeAgent({ policy: { chat_owner: "approval" } }),
      );

      expect(answer["status"]).toBe("pending_approval");
      expect(assign).not.toHaveBeenCalled();
      expect(history().map(({ status }) => status)).toEqual([
        "blocked",
        "pending",
      ]);
    });

    it("refuses an agent that does not exist, and the agent itself", async () => {
      await expect(
        call("chats_handoff", {
          chatJid: "ana@lid",
          to: { agentId: OTHER_AGENT },
        }),
      ).rejects.toMatchObject({ code: ErrorCodes.AGENT_NOT_FOUND });
      const self = makeAgent({ id: OTHER_AGENT });
      await expect(
        call(
          "chats_handoff",
          { chatJid: "ana@lid", to: { agentId: OTHER_AGENT } },
          self,
        ),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(history()).toEqual([]);
    });

    it("is one tool, with the arguments of both ways", () => {
      const tool = tools.find(({ name }) => name === "chats_handoff")!;
      expect(tool.inputSchema.required).toEqual(["chatJid", "to"]);
      expect(tool.inputSchema.properties).toHaveProperty("reason");
    });
  });

  it("names the chat by its id in an official device", async () => {
    const CHAT = "12345678-0000-4000-8000-000000000001";
    listDevices.mockResolvedValue([makeOfficialDevice({ id: D1 }).toJSON()]);
    conversations.addChat({
      deviceId: D1,
      jid: null,
      id: CHAT,
      type: "WHATSAPP_OFFICIAL",
      name: "Ana",
    });

    await call("messages_send", { to: CHAT, text: "oi", ...key });

    expect(last()).toMatchObject({
      kind: "send_message",
      chatId: CHAT,
      target: { type: "chat", label: "Ana" },
    });
  });
});
