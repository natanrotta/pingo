import { noHandoffs } from "@modules/ai-actions/test/no-handoffs";
import { ChannelRegistry } from "@modules/conversations/application/service/channel-registry.service";
import type {
  ChannelResendInput,
  IChannel,
} from "@modules/conversations/domain/provider/channel.interface";
import { chatIdOf } from "@modules/conversations/test/chat.factory";
import { InMemoryConversationsRepository } from "@modules/conversations/test/in-memory-conversations.repository";
import { InMemoryDevicesRepository } from "@modules/devices/test/in-memory-devices.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import {
  type ResendMessageInput,
  ResendMessageUseCase,
} from "./resend-message.use-case";

describe("ResendMessageUseCase", () => {
  let conversations: InMemoryConversationsRepository;
  let resent: { type: string; request: ChannelResendInput }[];
  /** The chat the channel says the new send is in, when it says one. */
  let sentIn: string | undefined;
  let useCase: ResendMessageUseCase;

  const input = (
    overrides: Partial<ResendMessageInput> = {},
  ): ResendMessageInput => ({
    accountId: "account-1",
    deviceId: "qr-1",
    messageId: "ours-1",
    idempotencyKey: "again-1",
    source: "api",
    recipientRule: "anyone",
    ...overrides,
  });

  const channel = (type: string) =>
    ({
      type,
      resend: (request: ChannelResendInput) => {
        resent.push({ type, request });
        return Promise.resolve({
          messageId: "new-1",
          status: "PENDING",
          ...(sentIn && { chatId: sentIn }),
        });
      },
    }) as unknown as IChannel;

  beforeEach(() => {
    const devices = new InMemoryDevicesRepository();
    devices.seed({ id: "qr-1", accountId: "account-1" });
    devices.seedOfficial({ id: "official-1", accountId: "account-1" });
    devices.seed({ id: "other-1", accountId: "account-2" });
    conversations = new InMemoryConversationsRepository();
    conversations.addChat({ deviceId: "qr-1", jid: "ana@lid" });
    conversations.addMessage({
      id: "ours-1",
      deviceId: "qr-1",
      chatJid: "ana@lid",
      fromMe: true,
    });
    conversations.addMessage({
      id: "theirs-1",
      deviceId: "qr-1",
      chatJid: "ana@lid",
    });
    conversations.addChat({
      deviceId: "official-1",
      jid: "5511@s",
      lastInboundAt: null,
    });
    conversations.addMessage({
      id: "official-ours-1",
      deviceId: "official-1",
      chatJid: "5511@s",
      fromMe: true,
    });
    resent = [];
    sentIn = undefined;
    useCase = new ResendMessageUseCase(
      devices,
      conversations,
      new ChannelRegistry([channel("WHATSAPP"), channel("WHATSAPP_OFFICIAL")]),
      noHandoffs(),
    );
  });

  it("asks the device's channel, under the new key", async () => {
    await expect(
      useCase.execute(input({ source: "dashboard", userId: "user-1" })),
    ).resolves.toEqual({ messageId: "new-1", status: "PENDING" });
    expect(resent).toEqual([
      {
        type: "WHATSAPP",
        request: {
          accountId: "account-1",
          deviceId: "qr-1",
          messageId: "ours-1",
          idempotencyKey: "again-1",
          source: "dashboard",
          allowedRecipients: [],
          userId: "user-1",
        },
      },
    ]);
  });

  it("names the agent that asks, when one does", async () => {
    await useCase.execute(input({ source: "mcp", sentByAgentId: "agent-1" }));
    expect(resent[0]!.request).toMatchObject({ sentByAgentId: "agent-1" });
  });

  it("from the dashboard, takes the chat for the user; from a token, never", async () => {
    sentIn = chatIdOf("ana@lid");
    conversations.addUser("user-1", "Ana");

    await useCase.execute(input());
    expect(conversations.assigneeOf(sentIn)).toBeNull();

    await useCase.execute(input({ source: "dashboard", userId: "user-1" }));
    expect(conversations.assigneeOf(sentIn)).toEqual({
      type: "user",
      id: "user-1",
      name: "Ana",
      avatarRef: "avatar-01",
    });
  });

  it("goes through the channel of each type, with the token's people", async () => {
    await useCase.execute(
      input({
        deviceId: "official-1",
        messageId: "official-ours-1",
        allowedRecipients: ["5511"],
      }),
    );
    expect(resent).toEqual([
      {
        type: "WHATSAPP_OFFICIAL",
        request: expect.objectContaining({
          deviceId: "official-1",
          messageId: "official-ours-1",
          allowedRecipients: ["5511"],
        }) as ChannelResendInput,
      },
    ]);
    expect(resent[0]!.request).not.toHaveProperty("userId");
  });

  it.each([
    ["a message the person sent", { messageId: "theirs-1" }],
    ["a message that does not exist", { messageId: "nothing" }],
    [
      "a message of another device of the account",
      { messageId: "official-ours-1" },
    ],
  ])("%s does not exist", async (_name, overrides) => {
    await expect(useCase.execute(input(overrides))).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.MESSAGE_NOT_FOUND,
    });
    expect(resent).toEqual([]);
  });

  it("a device of another account does not exist", async () => {
    await expect(
      useCase.execute(input({ deviceId: "other-1" })),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      useCase.execute(input({ accountId: "account-2" })),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(resent).toEqual([]);
  });

  it("a token for known people sends again only where the person wrote", async () => {
    await expect(
      useCase.execute(
        input({
          deviceId: "official-1",
          messageId: "official-ours-1",
          recipientRule: "known",
        }),
      ),
    ).rejects.toMatchObject({
      statusCode: 403,
      code: ErrorCodes.RECIPIENT_NOT_KNOWN,
    });
    expect(resent).toEqual([]);
    // Ana wrote: her chat may get it again.
    await useCase.execute(input({ recipientRule: "known" }));
    expect(resent).toHaveLength(1);
  });
});
