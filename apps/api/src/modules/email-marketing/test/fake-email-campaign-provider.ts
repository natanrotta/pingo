import type {
  IEmailCampaignProvider,
  OutgoingEmail,
  ProviderAccount,
  ProviderDomainTracking,
  ProviderUsage,
  ProviderWebhookRequest,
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

  /** Webhooks alive at the provider, by id. */
  readonly webhooks = new Map<
    string,
    ProviderWebhookRequest & { apiKey: string }
  >();
  /** Keys whose webhook calls are refused with this error. */
  readonly webhookFailures = new Map<string, Error>();
  private webhookCount = 0;

  async createWebhook(
    apiKey: string,
    webhook: ProviderWebhookRequest,
  ): Promise<{ id: string }> {
    const failure = this.webhookFailures.get(apiKey) ?? this.failWith;
    if (failure) throw failure;
    const id = `wh_${++this.webhookCount}`;
    this.webhooks.set(id, { ...webhook, apiKey });
    return { id };
  }

  /** Webhooks whose deletion fails, whatever the key. */
  readonly deleteFailures = new Map<string, Error>();

  async deleteWebhook(apiKey: string, id: string): Promise<void> {
    const failure =
      this.webhookFailures.get(apiKey) ?? this.deleteFailures.get(id);
    if (failure) throw failure;
    this.webhooks.delete(id);
  }

  tracking: ProviderDomainTracking = {
    name: "cuidda.digital",
    openTracking: false,
    clickTracking: false,
    subdomain: null,
    trackingRecord: null,
  };
  readonly trackingCalls: { domainId: string; subdomain?: string }[] = [];

  async domainTracking(
    _apiKey: string,
    domainId: string,
  ): Promise<ProviderDomainTracking> {
    if (this.failWith) throw this.failWith;
    this.trackingCalls.push({ domainId });
    return this.tracking;
  }

  async enableTracking(
    _apiKey: string,
    domainId: string,
    subdomain: string,
  ): Promise<ProviderDomainTracking> {
    if (this.failWith) throw this.failWith;
    this.trackingCalls.push({ domainId, subdomain });
    this.tracking = {
      ...this.tracking,
      openTracking: true,
      clickTracking: true,
      subdomain,
      trackingRecord: {
        name: `${subdomain}.${this.tracking.name}`,
        type: "CNAME",
        value: "track.millionsend-dns.com",
        status: "pending",
      },
    };
    return this.tracking;
  }
}
