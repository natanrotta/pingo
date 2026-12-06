import type {
  IEmailCampaignProvider,
  OutgoingEmail,
  ProviderAccount,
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

  async send(apiKey: string, email: OutgoingEmail): Promise<{ id: string }> {
    if (this.failWith) throw this.failWith;
    this.sent.push({ apiKey, email });
    return { id: `em_${this.sent.length}` };
  }
}
