import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import type { StatusTone } from "@/shared/components/ui/StatusBadge";
import type {
  AiAction,
  AiActionEvent,
  AiActionStatus,
} from "@/modules/ai-actions/domain/entities/AiAction";

/** A text of the `aiActions` namespace and what it interpolates. */
export interface Phrase {
  key: string;
  params?: Record<string, string>;
}

export const STATUS_TONES: Record<AiActionStatus, StatusTone> = {
  executed: "neutral",
  pending: "warning",
  handoff_open: "info",
  approved: "success",
  refused: "error",
  failed: "error",
  blocked: "neutral",
  handoff_assumed: "success",
};

export const isApprovalRequest = (action: Pick<AiAction, "status">) =>
  action.status === "pending";
export const isOpenHandoff = (action: Pick<AiAction, "status">) =>
  action.status === "handoff_open";

/** "Ana" of "Ana Souza". */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

/** The Decisão cell: who decided and where, or why nobody had to. */
export function decisionOf(action: AiAction): Phrase {
  if (action.decidedBy) {
    return {
      key: `decision.by.${action.decidedVia ?? "dashboard"}`,
      params: { name: firstName(action.decidedBy.name) },
    };
  }
  if (action.status === "blocked") return { key: "decision.policy" };
  if (action.status === "executed") return { key: "decision.direct" };
  if (isApprovalRequest(action) || isOpenHandoff(action)) {
    return { key: "decision.waiting" };
  }
  return { key: "decision.none" };
}

/** The Contexto cell: a text of its own, or a phrase for the kinds of target
 *  whose label is already the title. */
export function contextOf(action: AiAction): Phrase | string {
  const { target } = action;
  if (!target) return action.summary ?? "";
  if (target.type === "chat") return { key: "context.chat" };
  if (target.type === "campaign") return { key: "context.campaign" };
  if (target.type === "template") return { key: "context.template" };
  return target.label;
}

/** What a refusal hands over to the user, if anything. */
export function handedOver(
  action: Pick<AiAction, "chatId" | "dealId">,
): "deal" | "chat" | null {
  if (action.dealId) return "deal";
  return action.chatId ? "chat" : null;
}

/** The inbox with the action's chat open. */
export function chatPathOf(action: Pick<AiAction, "chatId">): string | null {
  if (!action.chatId) return null;
  return `${ROUTE_PATHS.inbox}?${new URLSearchParams({ chat: action.chatId })}`;
}

/** The board of the deal's origin: no route opens a deal by itself. */
export function dealPathOf(
  action: Pick<AiAction, "dealId" | "pipelineId">,
): string | null {
  if (!action.dealId || !action.pipelineId) return null;
  return ROUTE_PATHS.pipeline.replace(
    "/:pipelineId?",
    `/${encodeURIComponent(action.pipelineId)}`,
  );
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * "há 14 min", "há 3 h", "há 2 d"; past a week, the day. `null` under a
 * minute: the caller says "agora".
 */
export function relativeTime(
  iso: string,
  locale: string,
  now: Date = new Date(),
): string | null {
  const then = new Date(iso);
  const elapsed = Math.max(0, now.getTime() - then.getTime());
  if (elapsed < MINUTE) return null;
  if (elapsed >= 7 * DAY) {
    return then.toLocaleDateString(locale, {
      day: "2-digit",
      month: "short",
      ...(then.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
    });
  }
  const format = new Intl.RelativeTimeFormat(locale, {
    numeric: "always",
    style: "short",
  });
  if (elapsed < HOUR)
    return format.format(-Math.floor(elapsed / MINUTE), "minute");
  if (elapsed < DAY) return format.format(-Math.floor(elapsed / HOUR), "hour");
  return format.format(-Math.floor(elapsed / DAY), "day");
}

export type TimelineTone = "done" | "bad";

export interface TimelineStep {
  id: string;
  phrase: Phrase;
  tone: TimelineTone;
  at: string;
}

const PLAIN_EVENTS: Partial<
  Record<AiActionEvent["type"], { key: string; tone: TimelineTone }>
> = {
  executed: { key: "timeline.executed", tone: "done" },
  failed: { key: "timeline.failed", tone: "bad" },
  notice_sent: { key: "timeline.noticeSent", tone: "done" },
  notice_failed: { key: "timeline.noticeFailed", tone: "bad" },
  webhook_sent: { key: "timeline.webhookSent", tone: "done" },
  webhook_failed: { key: "timeline.webhookFailed", tone: "bad" },
};

const viaOf = (event: AiActionEvent, action: AiAction) =>
  event.detail?.via === "whatsapp" || event.detail?.via === "dashboard"
    ? event.detail.via
    : (action.decidedVia ?? "dashboard");

/** A step of "Andamento": what happened, by whom and where. */
export function timelineStep(
  event: AiActionEvent,
  action: AiAction,
): TimelineStep {
  const base = { id: event.id, at: event.createdAt };
  if (event.type === "requested") {
    return {
      ...base,
      tone: "done",
      phrase: {
        key: "timeline.requested",
        params: { agent: action.agent.name },
      },
    };
  }
  if (event.type === "decided" || event.type === "assumed") {
    // An approved action may have failed since: the event keeps the answer.
    const outcome =
      event.type === "assumed"
        ? "assumed"
        : event.detail?.decision === "refused" || action.status === "refused"
          ? "refused"
          : "approved";
    const name = action.decidedBy?.name;
    return {
      ...base,
      tone: outcome === "refused" ? "bad" : "done",
      phrase: name
        ? {
            key: `timeline.${outcome}.${viaOf(event, action)}`,
            params: { name },
          }
        : { key: `timeline.${outcome}.anonymous` },
    };
  }
  const plain = PLAIN_EVENTS[event.type];
  return {
    ...base,
    tone: plain?.tone ?? "done",
    phrase: { key: plain?.key ?? "timeline.other" },
  };
}
