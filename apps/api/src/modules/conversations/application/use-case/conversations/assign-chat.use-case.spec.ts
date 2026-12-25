import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { noHandoffs } from "@modules/ai-actions/test/no-handoffs";
import { userOrigin } from "@modules/activity/domain/value-object/actor";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import { chatIdOf } from "@modules/conversations/test/chat.factory";
import { InMemoryConversationsRepository } from "@modules/conversations/test/in-memory-conversations.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { mockLoggerProvider } from "@test/mocks";
import { AssignChatUseCase } from "./assign-chat.use-case";

describe("AssignChatUseCase", () => {
  let conversations: InMemoryConversationsRepository;
  let agents: InMemoryAgentsRepository;
  let useCase: AssignChatUseCase;
  const chatId = chatIdOf("ana@lid");
  const origin = userOrigin("user-1");
  const toUser = { type: "user", userId: "user-1" } as const;

  const assign = (
    assignee: Parameters<AssignChatUseCase["execute"]>[0]["assignee"],
    overrides: { accountId?: string; chatId?: string } = {},
  ) =>
    useCase.execute({
      accountId: "account-1",
      chatId,
      assignee,
      origin,
      ...overrides,
    });

  let handoffs: ReturnType<typeof noHandoffs>;

  beforeEach(() => {
    handoffs = noHandoffs();
    conversations = new InMemoryConversationsRepository();
    conversations.addChat({ deviceId: "d1", jid: "ana@lid" });
    conversations.addUser("user-1", "Ana", undefined, "user-12");
    agents = new InMemoryAgentsRepository();
    useCase = new AssignChatUseCase(
      conversations,
      agents,
      mockLoggerProvider(),
      handoffs,
    );
  });

  it("gives the chat to the user of the account", async () => {
    await expect(assign(toUser)).resolves.toEqual({
      type: "user",
      id: "user-1",
      name: "Ana",
      avatarRef: "user-12",
    });
    expect(conversations.assigneeOf(chatId)).toMatchObject({ id: "user-1" });
    expect(handoffs.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: "account-1",
        target: { chatId },
        userId: "user-1",
      }),
    );
  });

  it("gives the chat to an agent, with its name and colour", async () => {
    const agent = agents.seed({ name: "Vendas", color: 4 });
    conversations.addAgent({
      id: agent.id,
      key: agent.key,
      name: agent.name,
      color: agent.color,
    });

    await expect(assign({ type: "agent", agentId: agent.id })).resolves.toEqual(
      {
        type: "agent",
        id: agent.id,
        name: "Vendas",
        color: 4,
      },
    );
  });

  it("leaves the chat with nobody", async () => {
    await assign(toUser);
    await expect(assign(null)).resolves.toBeNull();
    expect(conversations.assigneeOf(chatId)).toBeNull();
  });

  it("gives a group too", async () => {
    conversations.addChat({ deviceId: "d1", jid: "1@g.us" });
    await expect(
      assign(toUser, { chatId: chatIdOf("1@g.us") }),
    ).resolves.toMatchObject({ type: "user" });
  });

  it("writes nothing when the chat is already with who is asked", async () => {
    await expect(assign(null)).resolves.toBeNull();
    expect(conversations.assigneeWrites).toBe(0);

    await assign(toUser);
    await expect(assign(toUser)).resolves.toMatchObject({ id: "user-1" });
    expect(conversations.assigneeWrites).toBe(1);
  });

  it("returns an agent that was turned off since, when nothing changes", async () => {
    const agent = agents.seed();
    await assign({ type: "agent", agentId: agent.id });
    await agents.update("account-1", agent.id, { active: false });

    await expect(
      assign({ type: "agent", agentId: agent.id }),
    ).resolves.toMatchObject({ type: "agent", id: agent.id });
  });

  it("refuses an agent that does not exist, was deleted or is of another account", async () => {
    const deleted = agents.seed();
    await agents.softDelete("account-1", deleted.id);
    const foreign = agents.seed({ accountId: "account-2" });

    for (const agentId of ["missing", deleted.id, foreign.id]) {
      await expect(assign({ type: "agent", agentId })).rejects.toMatchObject({
        code: ErrorCodes.AGENT_NOT_FOUND,
      });
    }
    expect(conversations.assigneeWrites).toBe(0);
  });

  it("refuses an agent that is turned off", async () => {
    const agent = agents.seed({ active: false });
    await expect(
      assign({ type: "agent", agentId: agent.id }),
    ).rejects.toMatchObject({ code: ErrorCodes.AGENT_INACTIVE });
    expect(conversations.assigneeWrites).toBe(0);
  });

  it("refuses a user that is not the account's", async () => {
    conversations.addUser("user-2", "Bia", "account-2");
    for (const userId of ["user-2", "missing"]) {
      await expect(assign({ type: "user", userId })).rejects.toMatchObject({
        code: ErrorCodes.USER_NOT_FOUND,
      });
    }
    expect(conversations.assigneeOf(chatId)).toBeNull();
  });

  it("never finds a chat of another account, a deleted one or none", async () => {
    await expect(
      assign(toUser, { accountId: "account-2" }),
    ).rejects.toMatchObject({ code: ErrorCodes.CHAT_NOT_FOUND });
    await expect(assign(toUser, { chatId: "missing" })).rejects.toMatchObject({
      code: ErrorCodes.CHAT_NOT_FOUND,
    });

    await conversations.deleteChat(
      "account-1",
      chatId,
      new Date(),
      SYSTEM_ORIGIN,
    );
    await expect(assign(toUser)).rejects.toMatchObject({
      code: ErrorCodes.CHAT_NOT_FOUND,
    });
    expect(conversations.assigneeWrites).toBe(0);
  });
});
