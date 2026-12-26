import type { TFunction } from "i18next";
import type {
  AccountEventDTO,
  AccountEventPayloads,
  AssignedPayloadDTO,
  CustomFieldsChangeDTO,
  EventLabelDTO,
} from "@pingo/shared-types";
import { formatCents } from "@/shared/utils/money";

type Translate = TFunction<["activity", "common", "contacts"]>;

const labels = (items: readonly EventLabelDTO[]): string =>
  items.map(({ label }) => label).join(", ");

const tagsText = (
  change: "added" | "removed",
  { tags }: { tags: EventLabelDTO[] },
  t: Translate,
): string => t(`tags.${change}`, { count: tags.length, tags: labels(tags) });

/** Which custom fields changed, never their values: the log has none. */
function customFieldsText(
  { template, customFields = [] }: CustomFieldsChangeDTO,
  t: Translate,
): string[] {
  const fields = labels(customFields);
  if (template)
    return [t(`template.${template.change}`, { name: template.name, fields })];
  return customFields.length > 0
    ? [t("fields.changed", { count: customFields.length, fields })]
    : [];
}

function valueText(
  { from, to }: { from: number | null; to: number | null },
  t: Translate,
): string {
  const values = {
    from: from === null ? "" : formatCents(from),
    to: to === null ? "" : formatCents(to),
  };
  if (to === null) return t("value.cleared", values);
  return t(from === null ? "value.set" : "value.changed", values);
}

/** Who has it now: taken by its author, passed on, or left with nobody. */
function assignedText(
  subject: "deal" | "chat",
  { to, from, taken }: AssignedPayloadDTO,
  t: Translate,
  channel = "",
): string {
  if (!to) return t(`${subject}.unassigned`, { channel });
  if (!taken) return t(`${subject}.passedOn`, { to: to.name, channel });
  return from
    ? t(`${subject}.takenFrom`, { to: to.name, from: from.name, channel })
    : t(`${subject}.taken`, { to: to.name, channel });
}

/** Which webhook it came through, and what was not made new by it. */
function leadText(
  payload: AccountEventPayloads["lead.received"],
  t: Translate,
): string {
  const { webhookName, contact, deal, assignment } = payload;
  return [
    t("lead.received", { webhook: webhookName }),
    ...(deal === "reused"
      ? [t("lead.dealReused")]
      : contact === "reused"
        ? [t("lead.contactReused")]
        : []),
    ...(assignment === "unavailable" ? [t("lead.unavailable")] : []),
  ].join(" · ");
}

/**
 * What a line of the history says, written here from the event's data (the
 * names are the ones of the moment).
 */
export function activityText(event: AccountEventDTO, t: Translate): string {
  switch (event.type) {
    case "contact.created":
      return t("contact.created", {
        source: t(`contacts:source.${event.payload.source}`),
      });
    case "contact.updated": {
      const { fields = [] } = event.payload;
      const own = fields.map((field) => t(`field.${field}`)).join(", ");
      return [
        ...(own
          ? [t("fields.changed", { count: fields.length, fields: own })]
          : []),
        ...customFieldsText(event.payload, t),
      ].join(" · ");
    }
    case "contact.tagged":
    case "deal.tagged":
      return tagsText("added", event.payload, t);
    case "contact.untagged":
    case "deal.untagged":
      return tagsText("removed", event.payload, t);
    case "contact.merged":
      return t("contact.merged");
    case "contact.deleted":
      return t("contact.deleted");
    case "deal.created":
      return t("deal.created", {
        pipeline: event.payload.pipelineName,
        stage: event.payload.stageName,
      });
    case "deal.updated": {
      const { valueCents } = event.payload;
      return [
        ...(valueCents ? [valueText(valueCents, t)] : []),
        ...customFieldsText(event.payload, t),
      ].join(" · ");
    }
    case "deal.stage_moved":
      return t("deal.stageMoved", {
        from: event.payload.fromStageName,
        to: event.payload.toStageName,
      });
    case "deal.won":
      return t("deal.won");
    case "deal.lost":
      return event.payload.reason
        ? t("deal.lostReason", { reason: event.payload.reason })
        : t("deal.lost");
    case "deal.reopened":
      return t("deal.reopened", { stage: event.payload.stageName });
    case "deal.assigned":
      return assignedText("deal", event.payload, t);
    case "deal.removed":
      return t("deal.removed", {
        pipeline: event.payload.pipelineName,
        stage: event.payload.stageName,
      });
    case "deal.stalled":
      return t("deal.stalled", {
        count: event.payload.stalledDays,
        stage: event.payload.stageName,
      });
    case "deal.note_added":
      return t("deal.noteAdded");
    case "lead.received":
      return leadText(event.payload, t);
    case "chat.started":
      return t(`chat.started.${event.payload.by}`, {
        channel: t(`common:deviceType.${event.payload.channel}`),
      });
    case "chat.assigned":
      return assignedText(
        "chat",
        event.payload,
        t,
        t(`common:deviceType.${event.payload.channel}`),
      );
    case "chat.updated":
      return t("chat.updated", {
        fields: event.payload.fields.map((f) => t(`field.${f}`)).join(", "),
        channel: t(`common:deviceType.${event.payload.channel}`),
      });
    case "chat.deleted":
      return t("chat.deleted", {
        channel: t(`common:deviceType.${event.payload.channel}`),
      });
    case "action.requested":
      return t("action.requested", { title: event.payload.title });
    case "action.decided":
      if (event.payload.adjust) return t("action.adjust");
      return t(`action.${event.payload.outcome}`, {
        via: event.payload.via ? t(`via.${event.payload.via}`) : "",
      }).trim();
    case "action.failed":
      return t("action.failed", { title: event.payload.title });
    case "handoff.opened":
      return t("handoff.opened", { title: event.payload.title });
    case "handoff.assumed":
      return t("handoff.assumed", { via: t(`via.${event.payload.via}`) });
    case "handoff.closed":
      return t("handoff.closed", { title: event.payload.title });
  }
}

/** Who did it: the user or the agent by name; with no author, the contact
 *  when it started the chat, the API's caller, else Pingo. */
export function activityActor(event: AccountEventDTO, t: Translate): string {
  if (event.actor) return event.actor.name;
  if (event.type === "chat.started" && event.payload.by === "contact")
    return t("actor.contact");
  return t(event.source === "api" ? "actor.api" : "actor.pingo");
}

/** Which deal a line is about, where many are told together. */
export function activityDeal(
  { type, pipelineName }: AccountEventDTO,
  t: Translate,
): string | null {
  // These two name their pipeline themselves.
  if (!pipelineName || type === "deal.created" || type === "deal.removed")
    return null;
  return t("dealIn", { pipeline: pipelineName });
}
