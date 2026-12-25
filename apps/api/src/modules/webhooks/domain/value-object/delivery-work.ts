import type { DeviceWebhookHook } from "@pingo/shared-types";

/** One URL of a device: what a `webhook-deliver` job works on. Its deliveries go in
 *  order, one at a time, and a slow URL does not hold the others. */
export interface DeliveryWork {
  deviceId: string;
  hook: DeviceWebhookHook;
}

/** A webhook of the account: everything it hears waits in one line. */
export interface AccountWebhookWork {
  accountId: string;
  webhookId: string;
}

/** One subject an agent is told about (`action:<id>`): what waits on it does
 *  not hold the other subjects of the agent. */
export interface AgentWork {
  accountId: string;
  agentId: string;
  subject: string;
}

/** What an `event-deliver` job works on. */
export type EventWork = AccountWebhookWork | AgentWork;

/** A line of deliveries, whatever its destination. */
export type AnyDeliveryWork = DeliveryWork | EventWork;

const ACTION_SUBJECT = "action:";

export const actionSubject = (actionId: string): string =>
  `${ACTION_SUBJECT}${actionId}`;

/** The action a subject is about, if it is one. */
export const actionOfSubject = (subject: string): string | null =>
  subject.startsWith(ACTION_SUBJECT)
    ? subject.slice(ACTION_SUBJECT.length)
    : null;
