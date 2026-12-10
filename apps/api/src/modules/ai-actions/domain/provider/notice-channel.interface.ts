/** A text the notifier is asked to send. */
export interface NoticeSend {
  accountId: string;
  /** The notifier, which the caller read with `findNotifier(accountId)`. */
  deviceId: string;
  /** Digits, with the country code. */
  phone: string;
  text: string;
  /** Names the send: asked twice, it goes once. */
  key: string;
  /** After this, an unsent one is dropped: late news is worse than none. */
  expiresAt: Date;
}

export interface NoticeSent {
  /** The queued message: an answer that quotes it is found by this id. */
  messageId: string;
  /** The number as WhatsApp addresses it (digits). */
  phone: string;
}

/** A text somebody wrote to the notifier. */
export interface NoticeInbound {
  messageId: string;
  /** Who wrote it (digits), as WhatsApp gave it; null when unknown. */
  phone: string | null;
  text: string;
  /** When WhatsApp says it was written. */
  at: Date;
  /** The message of ours it quotes, when that one is known. */
  quotedMessageId: string | null;
}

export interface NoticeInboundPage {
  messages: NoticeInbound[];
  /** Up to where the log was read. */
  cursor: number;
  hasMore: boolean;
}

/**
 * The notifier's WhatsApp, as Ações da IA needs it: the send queue and the
 * stored messages belong to modules that depend on this one, so it reaches
 * them only through this port, implemented where both are known
 * (`public-api`). The notifier answers nobody by itself: only what a use case
 * asks to send goes out, and what arrives is read here and nowhere else.
 */
export interface INoticeChannel {
  /** The language the account reads in. */
  languageOf(accountId: string): Promise<string>;
  /**
   * Queues a text from the notifier. `NUMBER_NOT_ON_WHATSAPP` when the number
   * has no WhatsApp. It is not a first contact and counts in no limit: the
   * recipient is the account's own user.
   */
  send(send: NoticeSend): Promise<NoticeSent>;
  /** The texts received after `cursor`, oldest first. */
  readInbound(input: {
    accountId: string;
    deviceId: string;
    cursor: number;
    limit: number;
  }): Promise<NoticeInboundPage>;
}
