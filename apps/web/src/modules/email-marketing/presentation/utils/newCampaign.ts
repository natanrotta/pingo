import {
  EMAIL_CAMPAIGN_LIMITS,
  type EmailAudienceDTO,
  type TagMatch,
} from "@pingo/shared-types";
import type {
  CreateEmailCampaignInput,
  EmailCampaignAction,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";
import {
  fromScheduledAt,
  scheduleProblem,
  toScheduledAt,
  type ScheduleInput,
  type ScheduleProblem,
} from "@/shared/utils/scheduleInput";

export const NEW_CAMPAIGN_STEPS = ["config", "contacts", "review"] as const;
export type NewCampaignStep = (typeof NEW_CAMPAIGN_STEPS)[number];

/** What the contacts step filters the list by. */
export interface AudienceFilter {
  search: string;
  tagIds: string[];
  tagMatch: TagMatch;
  campaigns: { participated: string[]; notParticipated: string[] };
}

/** Who gets it: the contacts ticked one by one, or every contact of the
 *  filter ("Selecionar todos"). */
export type AudienceSelection =
  | { mode: "ids"; ids: string[] }
  | { mode: "filter"; total: number };

export interface NewCampaignState {
  name: string;
  templateId: string;
  when: "now" | "schedule";
  schedule: ScheduleInput;
  filter: AudienceFilter;
  selection: AudienceSelection;
}

export const emptyCampaign = (schedule: ScheduleInput): NewCampaignState => ({
  name: "",
  templateId: "",
  when: "now",
  schedule,
  filter: {
    search: "",
    tagIds: [],
    tagMatch: "any",
    campaigns: { participated: [], notParticipated: [] },
  },
  selection: { mode: "ids", ids: [] },
});

export type NewCampaignError =
  | "nameRequired"
  | "templateRequired"
  | "contactsRequired"
  | "tooManyContacts"
  | `schedule_${ScheduleProblem}`;

/** How many get it, as far as the screen knows (the API leaves out who has
 *  no e-mail or unsubscribed). */
export const selectedCount = (selection: AudienceSelection) =>
  selection.mode === "ids" ? selection.ids.length : selection.total;

/** What keeps the step from going on, by field. A draft needs the first two
 *  steps but no schedule. */
export function stepErrors(
  state: NewCampaignState,
  step: NewCampaignStep,
  now = new Date(),
): Partial<Record<"name" | "template" | "schedule" | "contacts", NewCampaignError>> {
  const errors: Partial<
    Record<"name" | "template" | "schedule" | "contacts", NewCampaignError>
  > = {};
  if (step === "config") {
    if (!state.name.trim()) errors.name = "nameRequired";
    if (!state.templateId) errors.template = "templateRequired";
    if (state.when === "schedule") {
      const problem = scheduleProblem(state.schedule, now);
      if (problem) errors.schedule = `schedule_${problem}`;
    }
  }
  if (step === "contacts") {
    const { selection } = state;
    if (selectedCount(selection) === 0) errors.contacts = "contactsRequired";
    else if (
      selection.mode === "ids" &&
      selection.ids.length > EMAIL_CAMPAIGN_LIMITS.maxContactIds
    ) {
      errors.contacts = "tooManyContacts";
    }
  }
  return errors;
}

/** The audience as the API takes it. */
export function toAudience(state: NewCampaignState): EmailAudienceDTO {
  if (state.selection.mode === "ids") {
    return { kind: "contacts", contactIds: state.selection.ids };
  }
  const search = state.filter.search.trim();
  return {
    kind: "filter",
    ...(search ? { search } : {}),
    ...(state.filter.tagIds.length > 0
      ? { tagIds: state.filter.tagIds, tagMatch: state.filter.tagMatch }
      : {}),
    ...(hasCampaignFilter(state.filter) ? { campaigns: toCampaignFilter(state.filter) } : {}),
  };
}

/** "Salvar rascunho", "Enviar agora" or "Agendar envio". */
export function toCreateRequest(
  state: NewCampaignState,
  action: EmailCampaignAction,
): CreateEmailCampaignInput {
  const scheduledAt = action === "schedule" ? toScheduledAt(state.schedule) : null;
  return {
    name: state.name.trim(),
    templateId: state.templateId,
    audience: toAudience(state),
    action,
    ...(scheduledAt ? { scheduledAt } : {}),
  };
}

/** The action of the main button of the summary. */
export const submitAction = (state: NewCampaignState): EmailCampaignAction =>
  state.when === "schedule" ? "schedule" : "start";

/** Only the sides of the filter by campaign in use. */
const toCampaignFilter = ({ campaigns }: AudienceFilter) => ({
  ...(campaigns.participated.length > 0 ? { participated: campaigns.participated } : {}),
  ...(campaigns.notParticipated.length > 0
    ? { notParticipated: campaigns.notParticipated }
    : {}),
});

export const hasCampaignFilter = (filter: AudienceFilter) =>
  filter.campaigns.participated.length > 0 ||
  filter.campaigns.notParticipated.length > 0;

const DAY_MS = 24 * 3600_000;

/** The quick picks of a schedule, in São Paulo: tomorrow at 09:00 and 14:00,
 *  and the next Monday at 09:00 (unless that is tomorrow). */
export function quickSchedules(
  now = new Date(),
): { key: "tomorrowMorning" | "tomorrowAfternoon" | "monday"; value: ScheduleInput }[] {
  const today = fromScheduledAt(now.toISOString()).date;
  const noon = new Date(`${today}T12:00:00Z`);
  const dayAfter = (days: number) =>
    new Date(noon.getTime() + days * DAY_MS).toISOString().slice(0, 10);
  const weekday = noon.getUTCDay();
  // Monday is 1; on a Monday, the next one.
  const toMonday = (8 - weekday) % 7 || 7;
  const picks: ReturnType<typeof quickSchedules> = [
    { key: "tomorrowMorning", value: { date: dayAfter(1), time: "09:00" } },
    { key: "tomorrowAfternoon", value: { date: dayAfter(1), time: "14:00" } },
  ];
  // On a Sunday the next Monday is tomorrow, already offered.
  if (toMonday > 1) {
    picks.push({ key: "monday", value: { date: dayAfter(toMonday), time: "09:00" } });
  }
  return picks;
}
