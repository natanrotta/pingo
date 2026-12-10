import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type {
  INoticeChannel,
  NoticeInbound,
  NoticeInboundPage,
  NoticeSend,
  NoticeSent,
} from "@modules/ai-actions/domain/provider/notice-channel.interface";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";
import type { IWhatsAppGateway } from "@modules/devices/domain/provider/whatsapp-gateway.interface";
import type { IDeviceEventsRepository } from "@modules/events/domain/repository/device-events-repository.interface";
import type { IOutboxRepository } from "@modules/messaging/domain/repository/outbox-repository.interface";
import {
  isGroupJid,
  phoneOfJid,
} from "@modules/messaging/domain/value-object/wa-jid";
import { AccountLanguageService } from "@modules/public-api/application/service/account-language.service";
import { NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";

/** How far back in the chat a quoted notice is looked for. */
const QUOTED_WINDOW = 50;

/**
 * The notifier's WhatsApp, for Ações da IA: the send queue and the stored
 * messages of the hidden device (`device.is_notifier`). It goes straight to
 * the queue, never through `SendMessageUseCase`: that one resolves the device
 * as a sending device, which the notifier is not, and applies the limits of
 * first contacts, which do not concern a text to the account's own user.
 */
@injectable()
export class NoticeChannel implements INoticeChannel {
  constructor(
    @inject(DI_TOKENS.ConversationsRepository)
    private readonly conversations: IConversationsRepository,
    @inject(DI_TOKENS.OutboxRepository)
    private readonly outbox: IOutboxRepository,
    @inject(DI_TOKENS.DeviceEventsRepository)
    private readonly events: IDeviceEventsRepository,
    @inject(DI_TOKENS.WhatsAppGateway)
    private readonly gateway: IWhatsAppGateway,
    @inject(DI_TOKENS.SecretCipher)
    private readonly cipher: IContentCipher,
    @inject(AccountLanguageService)
    private readonly languages: AccountLanguageService,
  ) {}

  languageOf(accountId: string): Promise<string> {
    return this.languages.of(accountId);
  }

  async send(send: NoticeSend): Promise<NoticeSent> {
    const { accountId, deviceId, phone, text, key } = send;
    const previous = await this.outbox.findByIdempotencyKey(deviceId, key);
    if (previous) return { messageId: previous.id, phone };

    const recipient = await this.resolve(accountId, deviceId, phone);
    const result = await this.outbox.enqueue({
      deviceId,
      idempotencyKey: key,
      requestHash: this.cipher.fingerprint(`${recipient.jid}\n${text}`),
      source: "api",
      sentByUserId: null,
      toJid: recipient.jid,
      phone: recipient.phone,
      type: "text",
      content: { text },
      stored: { type: "text", content: { text } },
      expiresAt: send.expiresAt,
      firstContact: null,
    });
    if (result.kind === "first-contact-limit") {
      // Never asked for (`firstContact: null`).
      throw new Error("a notice counts in no first-contact limit");
    }
    return { messageId: result.message.id, phone: recipient.phone };
  }

  private async resolve(
    accountId: string,
    deviceId: string,
    phone: string,
  ): Promise<{ jid: string; phone: string }> {
    const known = await this.conversations.findChatByPhone(
      accountId,
      deviceId,
      phone,
    );
    if (known?.jid) return { jid: known.jid, phone: known.phone ?? phone };
    const found = await this.gateway.resolveRecipient(deviceId, phone);
    if (!found) {
      throw new NotFoundError(
        "This number is not on WhatsApp",
        undefined,
        ErrorCodes.NUMBER_NOT_ON_WHATSAPP,
      );
    }
    return { jid: found.jid, phone: found.phone ?? phone };
  }

  async readInbound(input: {
    accountId: string;
    deviceId: string;
    cursor: number;
    limit: number;
  }): Promise<NoticeInboundPage> {
    const { accountId, deviceId, cursor, limit } = input;
    const events = await this.events.listAfter(deviceId, cursor, limit);
    const last = events.at(-1);
    if (!last) return { messages: [], cursor, hasMore: false };

    const ids = events.flatMap((event) =>
      event.type === "message.received" &&
      event.payload.messageType === "text" &&
      // The notifier takes orders from one person, never from a group.
      !(event.payload.chatJid && isGroupJid(event.payload.chatJid))
        ? [event.payload.messageId]
        : [],
    );
    const stored = ids.length
      ? await this.conversations.findMessages(accountId, deviceId, ids)
      : [];
    const chats = new Map(
      (
        await this.conversations.findChatsById(accountId, deviceId, [
          ...new Set(stored.map((message) => message.chatId)),
        ])
      ).map((chat) => [chat.id, chat]),
    );
    const byId = new Map(stored.map((message) => [message.id, message]));
    const quotedOf = this.quotedFinder(accountId, deviceId);

    const messages: NoticeInbound[] = [];
    // In the order of the log, which is the order they arrived in.
    for (const id of ids) {
      const message = byId.get(id);
      if (!message || message.fromMe) continue;
      const { content } = message.toJSON();
      const text = content?.text?.trim();
      if (!text) continue;
      const chat = chats.get(message.chatId);
      messages.push({
        messageId: message.id,
        phone:
          chat?.phone ?? (message.chatJid ? phoneOfJid(message.chatJid) : null),
        text,
        at: message.sentAt,
        quotedMessageId: content?.quotedWaMessageId
          ? await quotedOf(message.chatId, content.quotedWaMessageId)
          : null,
      });
    }
    return { messages, cursor: last.seq, hasMore: events.length === limit };
  }

  /** Our id of the message WhatsApp's id names, among the chat's latest: a
   *  notice that is answered is a recent one. */
  private quotedFinder(accountId: string, deviceId: string) {
    const recent = new Map<string, Promise<Map<string, string>>>();
    return async (chatId: string, waMessageId: string) => {
      let ours = recent.get(chatId);
      if (!ours) {
        ours = this.conversations
          .listMessages(accountId, deviceId, { chatId, limit: QUOTED_WINDOW })
          .then(
            (list) =>
              new Map(
                list.flatMap((message): [string, string][] => {
                  const wa = message.toJSON().waMessageId;
                  return wa ? [[wa, message.id]] : [];
                }),
              ),
          );
        recent.set(chatId, ours);
      }
      return (await ours).get(waMessageId) ?? null;
    };
  }
}
