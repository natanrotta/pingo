import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { chatIdOf } from "@modules/conversations/test/chat.factory";
import { InMemoryConversationsRepository } from "@modules/conversations/test/in-memory-conversations.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { ClaimChatForAgentUseCase } from "./claim-chat-for-agent.use-case";

describe("ClaimChatForAgentUseCase", () => {
  let conversations: InMemoryConversationsRepository;
  let useCase: ClaimChatForAgentUseCase;
  const chatId = chatIdOf("ana@lid");
  const claim = (agentId: string, accountId = "account-1") =>
    useCase.execute({ accountId, chatId, agentId });

  beforeEach(() => {
    conversations = new InMemoryConversationsRepository();
    conversations.addChat({ deviceId: "d1", jid: "ana@lid" });
    conversations.addUser("user-1");
    useCase = new ClaimChatForAgentUseCase(conversations);
  });

  it("takes a chat that is with nobody", async () => {
    await expect(claim("agent-1")).resolves.toEqual({ claimed: true });
    expect(conversations.assigneeOf(chatId)).toMatchObject({
      type: "agent",
      id: "agent-1",
    });
  });

  it("goes on in a chat that is already its own, writing nothing", async () => {
    await claim("agent-1");
    await expect(claim("agent-1")).resolves.toEqual({ claimed: false });
    expect(conversations.assigneeWrites).toBe(1);
  });

  it("is refused in a chat of another agent", async () => {
    await claim("agent-1");
    await expect(claim("agent-2")).rejects.toMatchObject({
      code: ErrorCodes.AGENT_NOT_ASSIGNEE,
      statusCode: 403,
    });
    expect(conversations.assigneeOf(chatId)).toMatchObject({ id: "agent-1" });
  });

  it("is refused in a chat that is with the user", async () => {
    await conversations.setAssignee(
      "account-1",
      chatId,
      {
        type: "user",
        userId: "user-1",
      },
      SYSTEM_ORIGIN,
    );
    await expect(claim("agent-1")).rejects.toMatchObject({
      code: ErrorCodes.AGENT_NOT_ASSIGNEE,
    });
    expect(conversations.assigneeOf(chatId)).toMatchObject({ type: "user" });
  });

  it("never finds a chat of another account, or a deleted one", async () => {
    await expect(claim("agent-1", "account-2")).rejects.toMatchObject({
      code: ErrorCodes.CHAT_NOT_FOUND,
    });
    await conversations.deleteChat(
      "account-1",
      chatId,
      new Date(),
      SYSTEM_ORIGIN,
    );
    await expect(claim("agent-1")).rejects.toMatchObject({
      code: ErrorCodes.CHAT_NOT_FOUND,
    });
  });
});
