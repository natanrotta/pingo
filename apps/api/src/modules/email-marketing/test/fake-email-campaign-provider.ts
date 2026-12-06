import type {
  IEmailCampaignProvider,
  OutgoingEmail,
  ProviderAccount,
  ProviderUsage,
} from "@modules/email-marketing/domain/provider/email-campaign-provider.interface";
import { makeProviderAccount } from "./email-marketing.factory";

/** A provider for specs: `account` answers every check, or `failWith` is
 *  thrown; every send is kept in `sent`. */
export class FakeEmailCampaignProvider implements IEmailCampaignProvider {
  account: ProviderAccount = makeProviderAccount();
  failWith: Error | null = null;
  readonly checkedKeys: string[] = [];
  readonly sent: { apiKey: string; email: OutgoingEmail }[] = [];

  async checkAccount(apiKey: string): Promise<ProviderAccount> {
    this.checkedKeys.push(apiKey);
    if (this.failWith) throw this.failWith;
    return this.account;
  }

  /** Sends counted by the provider today beyond Pingo's own. */
  extraSentToday = 0;
  /** Thrown by the next sends, one each, before `failWith`. */
  readonly failNext: Error[] = [];

  async usage(apiKey: string): Promise<ProviderUsage> {
    this.checkedKeys.push(apiKey);
    if (this.failWith) throw this.failWith;
    return {
      dailyLimit: this.account.dailyLimit,
      sentToday: this.account.sentToday + this.extraSentToday,
      resetsAt: this.account.resetsAt,
    };
  }

  async send(apiKey: string, email: OutgoingEmail): Promise<{ id: string }> {
    const next = this.failNext.shift();
    if (next) throw next;
    if (this.failWith) throw this.failWith;
    this.sent.push({ apiKey, email });
    return { id: `em_${this.sent.length}` };
  }
}
