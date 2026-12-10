import type {
  INoticeChannel,
  NoticeInbound,
  NoticeInboundPage,
  NoticeSend,
  NoticeSent,
} from "@modules/ai-actions/domain/provider/notice-channel.interface";

/** The notifier's WhatsApp for specs: what was sent, and what "arrived". */
export class FakeNoticeChannel implements INoticeChannel {
  language = "pt-BR";
  readonly sent: NoticeSend[] = [];
  /** Set to make every send fail with it. */
  failure: Error | null = null;
  /** What WhatsApp says the typed number really is; the same when absent. */
  readonly canonical = new Map<string, string>();
  /** In the order they arrived; the cursor is the count already read. */
  readonly inbound: NoticeInbound[] = [];

  async languageOf(): Promise<string> {
    return this.language;
  }

  async send(send: NoticeSend): Promise<NoticeSent> {
    if (this.failure) throw this.failure;
    this.sent.push(send);
    return {
      messageId: `notice-message-${this.sent.length}`,
      phone: this.canonical.get(send.phone) ?? send.phone,
    };
  }

  async readInbound({
    cursor,
    limit,
  }: {
    cursor: number;
    limit: number;
  }): Promise<NoticeInboundPage> {
    const messages = this.inbound.slice(cursor, cursor + limit);
    return {
      messages,
      cursor: cursor + messages.length,
      hasMore: cursor + messages.length < this.inbound.length,
    };
  }

  /** A text arrives at the notifier. */
  receive(message: Partial<NoticeInbound> & { text: string }): void {
    this.inbound.push({
      messageId: `inbound-${this.inbound.length + 1}`,
      phone: null,
      at: new Date(),
      quotedMessageId: null,
      ...message,
    });
  }

  get texts(): string[] {
    return this.sent.map(({ text }) => text);
  }
}
