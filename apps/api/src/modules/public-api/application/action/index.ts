import type { AgentAction } from "./agent-action";
import { CHANNELS_ACTIONS } from "./channels.action";
import { CONTACTS_ACTIONS } from "./contacts.action";
import { CONVERSATIONS_ACTIONS } from "./conversations.action";
import { DEALS_ACTIONS } from "./deals.action";
import { EMAIL_ACTIONS } from "./email.action";
import { SCHEDULED_MESSAGES_ACTIONS } from "./scheduled-messages.action";

/** Every write an agent can ask for, in the order of the policy screen. */
export const AGENT_ACTIONS: readonly AgentAction[] = [
  ...CONVERSATIONS_ACTIONS,
  ...SCHEDULED_MESSAGES_ACTIONS,
  ...CONTACTS_ACTIONS,
  ...DEALS_ACTIONS,
  ...EMAIL_ACTIONS,
  ...CHANNELS_ACTIONS,
];
