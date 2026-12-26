import { inject, injectable } from "tsyringe";
import {
  CONTACT_IMPORT_STATUSES,
  type ContactImportProgressDTO,
  HISTORY_SYNC_STATUSES,
  type HistorySyncProgressDTO,
  LIVE_EVENT_TYPES,
  type LiveEventDTO,
  type LiveEventType,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type {
  ILiveEventsListener,
  LiveStream,
} from "@modules/events/domain/provider/live-events-listener.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { PgListenConnection } from "./pg-listen-connection";

/** Written by the triggers of migration `20261203120400_live_events` (and
 *  `20270102100000_email_campaigns_v2` for the e-mail campaigns,
 *  `20270105100000_pipeline_live` for the deals). */
export const LIVE_EVENTS_CHANNEL = "live_events";

const isLiveEventType = (value: unknown): value is LiveEventType =>
  (LIVE_EVENT_TYPES as readonly unknown[]).includes(value);
const isId = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;
const optionalId = (value: unknown): string | null =>
  isId(value) ? value : null;

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

/** The numbers of an import (`s`): from the connector for the pairing one,
 *  from `PrismaHistorySyncsRepository.notifyInternal` for a "sync now". */
function parseHistorySync(value: unknown): HistorySyncProgressDTO | null {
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
    errorCode: optionalId(errorCode),
  };
}

/** The numbers of an import of contacts (`i`), from
 *  `PrismaContactImportsRepository`. */
function parseContactImport(value: unknown): ContactImportProgressDTO | null {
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

/** `r` of `message.created` (migration `20261212100000_device_profile_and_live_direction`). */
const DIRECTIONS = { in: "inbound", out: "outbound" } as const;

/** The notice of a trigger (`{a, t, d, c?, m?, r?, s?}`, or `{a, t, e}` for
 *  `email_campaign.updated`, `{a, t, p}` for `deal.updated` and `{a, t, i}`
 *  for `contact_import.progress`, which belong
 *  to the account and carry the campaign `e` or the origin `p` instead of a
 *  device), or null when it is not one. `s` only
 *  comes with `history_sync.progress`, which needs it; `r` with
 *  `message.created`, where an unknown one is left out. */
export function parseLiveNotice(
  payload: string,
): { accountId: string; event: LiveEventDTO } | null {
  let notice: unknown;
  try {
    notice = JSON.parse(payload);
  } catch {
    return null;
  }
  if (typeof notice !== "object" || notice === null) return null;
  const { a, t, d, c, m, r, s, e, p, i } = notice as Record<string, unknown>;
  if (!isId(a) || !isLiveEventType(t)) return null;
  if (t === "bulk.progress") {
    const { u, k } = notice as Record<string, unknown>;
    if ((u !== null && !isId(u)) || (k !== "deal" && k !== "contact"))
      return null;
    return {
      accountId: a,
      event: {
        type: t,
        deviceId: null,
        chatId: null,
        messageId: null,
        bulkUserId: u,
        bulkKind: k,
      },
    };
  }
  if (t === "contact_import.progress") {
    const contactImport = parseContactImport(i);
    if (!contactImport) return null;
    return {
      accountId: a,
      event: {
        type: t,
        deviceId: null,
        chatId: null,
        messageId: null,
        contactImport,
      },
    };
  }
  if (t === "deal.updated") {
    if (!isId(p)) return null;
    return {
      accountId: a,
      event: {
        type: t,
        deviceId: null,
        chatId: null,
        messageId: null,
        pipelineId: p,
      },
    };
  }
  if (t === "email_campaign.updated") {
    if (!isId(e)) return null;
    return {
      accountId: a,
      event: {
        type: t,
        deviceId: null,
        chatId: null,
        messageId: null,
        campaignId: e,
      },
    };
  }
  if (!isId(d)) return null;
  const event: LiveEventDTO = {
    type: t,
    deviceId: d,
    chatId: optionalId(c),
    messageId: optionalId(m),
  };
  if (t === "message.created" && (r === "in" || r === "out")) {
    event.direction = DIRECTIONS[r];
  }
  if (t === "history_sync.progress") {
    const historySync = parseHistorySync(s);
    if (!historySync) return null;
    event.historySync = historySync;
  }
  return { accountId: a, event };
}

/** A sending campaign changes with every e-mail: at most one
 *  `email_campaign.updated` per campaign per this window reaches the tabs. */
export const CAMPAIGN_EVENT_WINDOW_MS = 1000;

/**
 * Coalesces the notices of each campaign: the first goes at once, the ones
 * that come within the window after it become ONE trailing notice at its end
 * (which opens a new window); a window with none ends quietly.
 */
export class CampaignEventCoalescer {
  private readonly windows = new Map<
    string,
    { timer: NodeJS.Timeout; pending: boolean }
  >();

  constructor(
    private readonly deliver: (accountId: string, event: LiveEventDTO) => void,
    private readonly windowMs = CAMPAIGN_EVENT_WINDOW_MS,
  ) {}

  push(accountId: string, event: LiveEventDTO): void {
    const key = `${accountId}:${event.campaignId ?? ""}`;
    const open = this.windows.get(key);
    if (open) {
      open.pending = true;
      return;
    }
    this.deliver(accountId, event);
    this.open(key, accountId, event);
  }

  /** Drops what is waiting (the streams are closing). */
  stop(): void {
    for (const { timer } of this.windows.values()) clearTimeout(timer);
    this.windows.clear();
  }

  private open(key: string, accountId: string, event: LiveEventDTO): void {
    const window = {
      pending: false,
      timer: setTimeout(() => {
        this.windows.delete(key);
        if (!window.pending) return;
        this.deliver(accountId, event);
        this.open(key, accountId, event);
      }, this.windowMs),
    };
    window.timer.unref();
    this.windows.set(key, window);
  }
}

/** `LISTEN live_events`, opened with the first stream. */
@injectable()
export class PgLiveEventsListener implements ILiveEventsListener {
  private readonly streams = new Map<string, Set<LiveStream>>();
  private readonly connection: PgListenConnection;
  private isShutDown = false;
  private readonly campaigns = new CampaignEventCoalescer((accountId, event) =>
    this.send(accountId, event),
  );

  constructor(
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {
    this.connection = new PgListenConnection(LIVE_EVENTS_CHANNEL, logger, {
      notification: (payload) => this.dispatch(payload),
      // The first streams opened before it listened, and a lost connection
      // missed what was told meanwhile.
      listening: () => this.each((stream) => stream.resync()),
    });
  }

  subscribe(accountId: string, stream: LiveStream): () => void {
    // A request that got here while the server shut down would hold it open.
    if (this.isShutDown) {
      stream.end();
      return () => undefined;
    }
    let streams = this.streams.get(accountId);
    if (!streams) {
      streams = new Set();
      this.streams.set(accountId, streams);
    }
    streams.add(stream);
    this.connection.start();
    return () => {
      const current = this.streams.get(accountId);
      current?.delete(stream);
      if (current?.size === 0) this.streams.delete(accountId);
    };
  }

  count(accountId: string): number {
    return this.streams.get(accountId)?.size ?? 0;
  }

  total(): number {
    let total = 0;
    for (const streams of this.streams.values()) total += streams.size;
    return total;
  }

  async shutdown(): Promise<void> {
    this.isShutDown = true;
    this.campaigns.stop();
    const open = [...this.streams.values()].flatMap((set) => [...set]);
    this.streams.clear();
    for (const stream of open) stream.end();
    await this.connection.stop();
  }

  private dispatch(payload: string): void {
    const notice = parseLiveNotice(payload);
    if (!notice) {
      // Whoever wrote it chose the text: only its size is logged.
      this.logger.warn(
        { length: payload.length },
        "ignored a live event it cannot read",
      );
      return;
    }
    if (notice.event.type === "email_campaign.updated") {
      this.campaigns.push(notice.accountId, notice.event);
      return;
    }
    this.send(notice.accountId, notice.event);
  }

  private send(accountId: string, event: LiveEventDTO): void {
    for (const stream of this.streams.get(accountId) ?? []) {
      stream.send(event);
    }
  }

  private each(run: (stream: LiveStream) => void): void {
    for (const streams of this.streams.values()) {
      for (const stream of streams) run(stream);
    }
  }
}
