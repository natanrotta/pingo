import type {
  AccountEventType,
  DeviceType,
  PlatformFeature,
} from "@pingo/shared-types";
import type { WorkSubject } from "@modules/ai-actions/domain/value-object/agent-dispatch";
import type { DeliveredEvent } from "../entity/webhook-delivery.entity";

/** A mass operation somebody listens to, until it goes quiet. */
export interface AccountEventBatch {
  batchId: string;
  /** Its first and its last event so far. */
  fromSeq: number;
  lastSeq: number;
  dueAt: Date;
}

export interface BatchCount {
  type: AccountEventType;
  pipelineId: string | null;
  count: number;
}

/** What of a batch is counted. */
export interface BatchReading {
  since: Date;
  types: readonly AccountEventType[];
  /** Of the events of a chat. */
  channels: readonly DeviceType[];
}

export interface NewAccountDelivery {
  webhookId: string;
  /** Queued twice with one `eventId`, it goes once. */
  event: DeliveredEvent;
  eventType: string;
  seq: number;
}

/** What happened to one subject of an agent, for its queue. */
export interface GatheredWork {
  agentId: string;
  subject: WorkSubject;
  /** In order. */
  eventIds: string[];
  /** Theirs, each once, in order. */
  eventTypes: AccountEventType[];
  dueAt: Date;
  /** Not put off past this moment; null for as long as more comes. */
  gatherUntil: Date | null;
}

/** Who has an open deal or a chat of a contact: a line for each of them. */
export interface ContactHolder {
  contactId: string;
  agentId: string | null;
  /** With nobody: neither an agent nor the team. */
  isFree: boolean;
  /** Of the deal. */
  pipelineId: string | null;
  /** Of the chat. */
  deviceId: string | null;
}

export interface AccountFanOut {
  accountId: string;
  /** The position of the last event numbered. Nothing is saved when another
   *  process moved it meanwhile. */
  fromSeq: number;
  /** The events that take the next positions, in this order. */
  eventIds: string[];
  deliveries: NewAccountDelivery[];
  works: GatheredWork[];
  /** Opened, or that got more events. */
  open: AccountEventBatch[];
  /** Told now. */
  closed: string[];
}

/** The events of an account becoming deliveries. System-triggered: never
 *  reachable from a request. */
export interface IAccountEventRelayRepository {
  /** The accounts with events to number, or with a batch gone quiet. */
  pending(limit: number): Promise<string[]>;
  listBatches(accountId: string): Promise<AccountEventBatch[]>;
  countBatch(
    accountId: string,
    batch: AccountEventBatch,
    reading: BatchReading,
  ): Promise<BatchCount[]>;
  /** The modules that are on in the account. */
  activeModules(accountId: string): Promise<PlatformFeature[]>;
  /** For whom the agents' events are. A contact that was deleted is read with
   *  the chats that went with it. */
  holdersOf(accountId: string, contactIds: string[]): Promise<ContactHolder[]>;
  /** The device of each chat. */
  devicesOf(accountId: string, chatIds: string[]): Promise<Map<string, string>>;
  /** The agent that asked for each action. */
  askersOf(
    accountId: string,
    aiActionIds: string[],
  ): Promise<Map<string, string>>;
  /** All of it, or nothing. False when the position had moved. */
  fanOut(fanOut: AccountFanOut): Promise<boolean>;
}
