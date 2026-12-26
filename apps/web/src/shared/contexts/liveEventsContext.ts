import { createContext } from "react";
import {
  CONTACT_IMPORT_STATUSES,
  HISTORY_SYNC_STATUSES,
  type ContactImportProgressDTO,
  LIVE_EVENT_TYPES,
  type HistorySyncProgressDTO,
  type LiveEventDTO,
  type LiveEventType,
} from "@pingo/shared-types";

/** What a screen hears from the live stream. */
export interface LiveEventsListener {
  /** Something changed: the event names it by ids only. */
  onEvent?: (event: LiveEventDTO) => void;
  /** Events may have been missed (the stream came back, the server said so,
   *  or it has been down a while — then every 30 s until it is back): read
   *  again what is on screen. */
  onResync?: () => void;
  /** The stream dropped (or went silent) and waits to open again: once per
   *  outage. */
  onDown?: () => void;
}

export interface LiveEvents {
  /** Returns how to stop listening. */
  subscribe: (listener: LiveEventsListener) => () => void;
}

/** No provider (signed out, a test): nothing is ever heard. */
export const LiveEventsContext = createContext<LiveEvents>({
  subscribe: () => () => undefined,
});

const isId = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

/** The numbers of an import, which `history_sync.progress` must carry. */
function readHistorySync(value: unknown): HistorySyncProgressDTO | null {
  if (typeof value !== "object" || value === null) return null;
  const { id, status, done, total, errorCode } = value as Record<
    string,
    unknown
  >;
  if (
    !isId(id) ||
    !(HISTORY_SYNC_STATUSES as readonly unknown[]).includes(status) ||
    !isCount(done) ||
    !isCount(total)
  ) {
    return null;
  }
  return {
    id,
    status: status as HistorySyncProgressDTO["status"],
    done,
    total,
    errorCode: isId(errorCode) ? errorCode : null,
  };
}

/** The numbers of an import of contacts (`contact_import.progress`). */
function readContactImport(value: unknown): ContactImportProgressDTO | null {
  if (typeof value !== "object" || value === null) return null;
  const { id, status, totalRows, processedRows, counters } = value as Record<
    string,
    unknown
  >;
  if (
    !isId(id) ||
    !(CONTACT_IMPORT_STATUSES as readonly unknown[]).includes(status) ||
    !isCount(totalRows) ||
    !isCount(processedRows) ||
    typeof counters !== "object" ||
    counters === null
  ) {
    return null;
  }
  const { created, updated, skipped, failed } = counters as Record<
    string,
    unknown
  >;
  if (
    !isCount(created) ||
    !isCount(updated) ||
    !isCount(skipped) ||
    !isCount(failed)
  ) {
    return null;
  }
  return {
    id,
    status: status as ContactImportProgressDTO["status"],
    totalRows,
    processedRows,
    counters: { created, updated, skipped, failed },
  };
}

/** What the server sent, when it is an event this build knows. */
export function readLiveEvent(data: unknown): LiveEventDTO | null {
  if (typeof data !== "object" || data === null) return null;
  const {
    type,
    deviceId,
    chatId,
    messageId,
    direction,
    historySync,
    campaignId,
    pipelineId,
    contactImport,
  } = data as Record<string, unknown>;
  if (!(LIVE_EVENT_TYPES as readonly unknown[]).includes(type)) return null;
  if (type === "bulk.progress")
    return { type, deviceId: null, chatId: null, messageId: null };
  // An e-mail campaign belongs to the account, not to a device.
  if (type === "email_campaign.updated") {
    return isId(campaignId)
      ? {
          type,
          deviceId: null,
          chatId: null,
          messageId: null,
          campaignId,
        }
      : null;
  }
  // So do its imports of contacts.
  if (type === "contact_import.progress") {
    const progress = readContactImport(contactImport);
    return progress
      ? {
          type,
          deviceId: null,
          chatId: null,
          messageId: null,
          contactImport: progress,
        }
      : null;
  }
  // So do the deals of an origin.
  if (type === "deal.updated") {
    return isId(pipelineId)
      ? { type, deviceId: null, chatId: null, messageId: null, pipelineId }
      : null;
  }
  if (!isId(deviceId)) return null;
  const event: LiveEventDTO = {
    type: type as LiveEventType,
    deviceId,
    chatId: isId(chatId) ? chatId : null,
    messageId: isId(messageId) ? messageId : null,
  };
  if (
    type === "message.created" &&
    (direction === "inbound" || direction === "outbound")
  ) {
    event.direction = direction;
  }
  if (type === "history_sync.progress") {
    const progress = readHistorySync(historySync);
    if (!progress) return null;
    event.historySync = progress;
  }
  return event;
}
