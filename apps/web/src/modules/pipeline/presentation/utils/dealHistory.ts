import type {
  DealAssignee,
  DealEvent,
} from "@/modules/pipeline/domain/entities/Pipeline";

type Translate = (key: string, options?: Record<string, string>) => string;

const nameOf = (assignee: DealAssignee | null, t: Translate): string =>
  assignee ? assignee.name : t("deals.history.nobody");

/**
 * What a line of the history says, written here from the event's data (the
 * names are the ones of the moment). `t` is the `pipeline` namespace and
 * `tc` is `common`, for the channel's name.
 */
export function dealEventText(
  event: DealEvent,
  t: Translate,
  tc: Translate,
): string {
  const key = (name: string) => `deals.history.events.${name}`;
  switch (event.type) {
    case "deal_created":
      return t(key("deal_created"), {
        pipeline: event.payload.pipelineName,
        stage: event.payload.stageName,
      });
    case "assigned": {
      const { to, from } = event.payload;
      return from
        ? t(key("assignedFrom"), { to: to.name, from: from.name })
        : t(key("assigned"), { to: to.name });
    }
    case "passed_on":
      return event.payload.to
        ? t(key("passed_on"), { to: nameOf(event.payload.to, t) })
        : t(key("passed_on_none"));
    case "chat_started":
      return t(key(`chat_started.${event.payload.by}`), {
        channel: tc(`deviceType.${event.payload.channel}`),
      });
    case "stage_moved":
      return t(key("stage_moved"), {
        from: event.payload.fromStageName,
        to: event.payload.toStageName,
      });
    case "won":
      return t(key("won"));
    case "lost":
      return event.payload.reason
        ? t(key("lostReason"), { reason: event.payload.reason })
        : t(key("lost"));
    case "reopened":
      return t(key("reopened"), { stage: event.payload.stageName });
    case "action_required":
      return t(key(`action_required.${event.payload.mode}`), {
        title: event.payload.title,
      });
    case "action_resolved":
      return t(key(`action_resolved.${event.payload.outcome}`), {
        via: t(`deals.history.via.${event.payload.via}`),
      });
    case "action_failed":
      return t(key("action_failed"), { title: event.payload.title });
    case "removed":
      return t(key("removed"), {
        pipeline: event.payload.pipelineName,
        stage: event.payload.stageName,
      });
  }
}

/** Who did it: the user or the agent by name; with no author, the contact
 *  when it started the chat, else Pingo. */
export function dealEventActor(event: DealEvent, t: Translate): string {
  if (event.actor) return event.actor.name;
  const byContact =
    event.type === "chat_started" && event.payload.by === "contact";
  return t(`deals.history.actor.${byContact ? "contact" : "pingo"}`);
}
