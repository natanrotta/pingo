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
  scheduleProblem,
  toScheduledAt,
  type ScheduleInput,
  type ScheduleProblem,
} from "./scheduleInput";

export const WIZARD_STEPS = ["name", "template", "contacts", "review"] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];

/** A single campaign, or a variation of a test (an existing one or new). */
export type CampaignKind = "single" | "existingTest" | "newTest";

export interface WizardAudience {
  /** Every contact that matches the filter, or the ones ticked. */
  mode: "filter" | "contacts";
  search: string;
  tagIds: string[];
  tagMatch: TagMatch;
  contactIds: string[];
}

export interface WizardState {
  name: string;
  kind: CampaignKind;
  abTestId: string;
  abTestName: string;
  templateId: string;
  audience: WizardAudience;
  when: "now" | "schedule";
  schedule: ScheduleInput;
}

export const emptyWizard = (schedule: ScheduleInput): WizardState => ({
  name: "",
  kind: "single",
  abTestId: "",
  abTestName: "",
  templateId: "",
  audience: {
    mode: "filter",
    search: "",
    tagIds: [],
    tagMatch: "any",
    contactIds: [],
  },
  when: "now",
  schedule,
});

export type WizardError =
  | "nameRequired"
  | "abTestRequired"
  | "abTestNameRequired"
  | "templateRequired"
  | "contactsRequired"
  | "tooManyContacts"
  | `schedule_${ScheduleProblem}`;

/** What keeps the step from going on, by field. */
export function stepErrors(
  state: WizardState,
  step: WizardStep,
  now = new Date(),
): Partial<Record<string, WizardError>> {
  const errors: Partial<Record<string, WizardError>> = {};
  if (step === "name") {
    if (!state.name.trim()) errors["name"] = "nameRequired";
    if (state.kind === "existingTest" && !state.abTestId) {
      errors["abTest"] = "abTestRequired";
    }
    if (state.kind === "newTest" && !state.abTestName.trim()) {
      errors["abTestName"] = "abTestNameRequired";
    }
  }
  if (step === "template" && !state.templateId) {
    errors["template"] = "templateRequired";
  }
  if (step === "contacts" && state.audience.mode === "contacts") {
    if (state.audience.contactIds.length === 0) {
      errors["contacts"] = "contactsRequired";
    } else if (
      state.audience.contactIds.length > EMAIL_CAMPAIGN_LIMITS.maxContactIds
    ) {
      errors["contacts"] = "tooManyContacts";
    }
  }
  if (step === "review" && state.when === "schedule") {
    const problem = scheduleProblem(state.schedule, now);
    if (problem) errors["schedule"] = `schedule_${problem}`;
  }
  return errors;
}

/** The audience as the API takes it. */
export function toAudience(audience: WizardAudience): EmailAudienceDTO {
  if (audience.mode === "contacts") {
    return { kind: "contacts", contactIds: audience.contactIds };
  }
  const search = audience.search.trim();
  return {
    kind: "filter",
    ...(search ? { search } : {}),
    ...(audience.tagIds.length > 0
      ? { tagIds: audience.tagIds, tagMatch: audience.tagMatch }
      : {}),
  };
}

/** The test the campaign is a variation of, as the API takes it. */
export function toAbTest(
  state: WizardState,
): CreateEmailCampaignInput["abTest"] {
  if (state.kind === "existingTest") return { id: state.abTestId };
  if (state.kind === "newTest") return { name: state.abTestName.trim() };
  return null;
}

/** "Salvar rascunho", "Criar e iniciar" or "Agendar envio". */
export function toCreateRequest(
  state: WizardState,
  action: EmailCampaignAction,
): CreateEmailCampaignInput {
  const scheduledAt =
    action === "schedule" ? toScheduledAt(state.schedule) : null;
  return {
    name: state.name.trim(),
    templateId: state.templateId,
    audience: toAudience(state.audience),
    abTest: toAbTest(state),
    action,
    ...(scheduledAt ? { scheduledAt } : {}),
  };
}

/** The action of the main button of the review. */
export const submitAction = (state: WizardState): EmailCampaignAction =>
  state.when === "schedule" ? "schedule" : "start";
