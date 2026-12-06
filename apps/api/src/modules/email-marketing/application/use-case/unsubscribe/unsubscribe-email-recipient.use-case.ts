import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IEmailUnsubscribeLinks } from "@modules/email-marketing/domain/provider/email-unsubscribe-links.interface";
import type {
  IEmailSendsRepository,
  UnsubscribeTarget,
} from "@modules/email-marketing/domain/repository/email-sends-repository.interface";
import type { IEmailSuppressionsRepository } from "@modules/email-marketing/domain/repository/email-suppressions-repository.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** A link this server signed: the sender's name to show (`null` once
 *  disconnected, or when the recipient is gone). */
export interface UnsubscribeLink {
  recipientId: string;
  fromName: string | null;
}

/**
 * The public unsubscribe link of a campaign e-mail (no session: the token is
 * this server's signature of the recipient id). Looking at the link changes
 * nothing (mail scanners open links); a POST, from the page's button or a
 * mail client's one-click (RFC 8058), suppresses the address the e-mail went
 * to for every campaign of the account, whatever contact holds it later.
 *
 * A signed link whose recipient is gone (only an account deletion removes
 * one: contacts are soft-deleted) answers the same success: the account
 * sends nothing anymore, and the answer says nothing about it.
 */
@injectable()
export class UnsubscribeEmailRecipientUseCase {
  constructor(
    @inject(DI_TOKENS.EmailUnsubscribeLinks)
    private readonly links: IEmailUnsubscribeLinks,
    @inject(DI_TOKENS.EmailSendsRepository)
    private readonly sends: IEmailSendsRepository,
    @inject(DI_TOKENS.EmailSuppressionsRepository)
    private readonly suppressions: IEmailSuppressionsRepository,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  private async resolve(
    token: string,
  ): Promise<{ recipientId: string; target: UnsubscribeTarget | null } | null> {
    const recipientId = this.links.verify(token);
    if (!recipientId) return null;
    const target = await this.sends.unsubscribeTargetInternal(recipientId);
    return { recipientId, target };
  }

  /** Who the link is of; `null` only for a token this server did not sign. */
  async find(token: string): Promise<UnsubscribeLink | null> {
    const link = await this.resolve(token);
    if (!link) return null;
    return {
      recipientId: link.recipientId,
      fromName: link.target?.fromName ?? null,
    };
  }

  /** The same answer for a second click. */
  async execute(
    token: string,
    now = new Date(),
  ): Promise<UnsubscribeLink | null> {
    const link = await this.resolve(token);
    if (!link) return null;
    const { recipientId, target } = link;
    if (!target) {
      this.logger.info(
        { recipientId },
        "an unsubscribe link of a recipient that is gone",
      );
      return { recipientId, fromName: null };
    }
    await this.suppressions.suppressInternal(
      target.accountId,
      target.email,
      "unsubscribed",
      recipientId,
    );
    await this.sends.markUnsubscribedInternal(
      target.accountId,
      recipientId,
      now,
    );
    this.logger.info(
      { accountId: target.accountId, recipientId },
      "an address unsubscribed from the account's e-mail campaigns",
    );
    return { recipientId, fromName: target.fromName };
  }
}
