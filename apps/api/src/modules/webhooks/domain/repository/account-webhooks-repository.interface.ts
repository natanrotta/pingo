import type {
  AccountEventType,
  AccountWebhookPauseReason,
} from "@pingo/shared-types";
import type { AccountWebhook } from "../entity/account-webhook.entity";
import type { AccountWebhookWork } from "../value-object/delivery-work";

export interface NewAccountWebhook {
  id: string;
  accountId: string;
  url: string;
  sealedSecret: string;
  eventTypes: AccountEventType[];
  pipelineIds: string[];
}

export interface AccountWebhookChange {
  url?: string | undefined;
  /** Of the new URL: with it, what waits starts its attempts over, now. */
  sealedSecret?: string | undefined;
  eventTypes?: AccountEventType[] | undefined;
  pipelineIds?: string[] | undefined;
  /** `false` starts it again: it listens from now on, with no failure
   *  counted. Nothing changes in one that is already so. */
  paused?: boolean | undefined;
}

/** Whom the account warns of a webhook that stopped. */
export interface AccountAdmin {
  name: string;
  email: string;
  language: string;
}

export interface IAccountWebhooksRepository {
  /** The oldest first. */
  list(accountId: string): Promise<AccountWebhook[]>;
  findById(accountId: string, id: string): Promise<AccountWebhook | null>;
  /** null when the account already has `max`. */
  create(data: NewAccountWebhook, max: number): Promise<AccountWebhook | null>;
  update(
    accountId: string,
    id: string,
    change: AccountWebhookChange,
  ): Promise<AccountWebhook | null>;
  /** With its deliveries. False when there was none. */
  delete(accountId: string, id: string): Promise<boolean>;
  // ── System-triggered (never reachable from a request) ──────────────────
  /** The ones not paused; none while the account has not the module. */
  listListening(accountId: string): Promise<AccountWebhook[]>;
  /** One was accepted: the failures in a row are over. */
  recordDelivered(work: AccountWebhookWork): Promise<void>;
  /** One more given up. `gone`, or `max` of them in a row, pause it. Whether
   *  this one did. */
  recordDead(
    work: AccountWebhookWork,
    options: { gone: boolean; max: number },
  ): Promise<Exclude<AccountWebhookPauseReason, "manual"> | null>;
  /** The ones who can enter the account now. */
  listAdmins(accountId: string): Promise<AccountAdmin[]>;
}
