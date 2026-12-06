import { describe, expect, it } from "vitest";
import { EMAIL_CAMPAIGN_LIMITS } from "@pingo/shared-types";
import {
  emptyWizard,
  stepErrors,
  submitAction,
  toAudience,
  toCreateRequest,
  type WizardState,
} from "./campaignWizard";

const NOW = new Date("2026-01-10T12:00:00Z");
const base = (): WizardState => ({
  ...emptyWizard({ date: "2026-01-12", time: "09:00" }),
  name: "Black Friday",
  templateId: "t-1",
});

describe("campaignWizard", () => {
  it("step 1 needs a name, and the test of a variation", () => {
    expect(stepErrors({ ...base(), name: " " }, "name")).toEqual({
      name: "nameRequired",
    });
    expect(stepErrors({ ...base(), kind: "existingTest" }, "name")).toEqual({
      abTest: "abTestRequired",
    });
    expect(stepErrors({ ...base(), kind: "newTest" }, "name")).toEqual({
      abTestName: "abTestNameRequired",
    });
    expect(stepErrors(base(), "name")).toEqual({});
  });

  it("step 2 needs a template", () => {
    expect(stepErrors({ ...base(), templateId: "" }, "template")).toEqual({
      template: "templateRequired",
    });
  });

  it("step 3 needs a contact ticked, at most the limit", () => {
    const picked = (n: number): WizardState => ({
      ...base(),
      audience: {
        ...base().audience,
        mode: "contacts",
        contactIds: Array.from({ length: n }, (_, i) => `c-${i}`),
      },
    });
    expect(stepErrors(picked(0), "contacts")).toEqual({
      contacts: "contactsRequired",
    });
    expect(
      stepErrors(picked(EMAIL_CAMPAIGN_LIMITS.maxContactIds + 1), "contacts"),
    ).toEqual({ contacts: "tooManyContacts" });
    // A filter may match nobody yet: the review says so.
    expect(stepErrors(base(), "contacts")).toEqual({});
  });

  it("step 4 checks the schedule only when scheduling", () => {
    const soon: WizardState = {
      ...base(),
      when: "schedule",
      schedule: { date: "2026-01-10", time: "09:01" },
    };
    expect(stepErrors(soon, "review", NOW)).toEqual({
      schedule: "schedule_too_soon",
    });
    expect(stepErrors({ ...soon, when: "now" }, "review", NOW)).toEqual({});
  });

  it("sends a filter without its empty parts, or the ticked ids", () => {
    expect(toAudience(base().audience)).toEqual({ kind: "filter" });
    expect(
      toAudience({
        ...base().audience,
        search: " ana ",
        tagIds: ["t"],
        tagMatch: "all",
      }),
    ).toEqual({ kind: "filter", search: "ana", tagIds: ["t"], tagMatch: "all" });
    expect(
      toAudience({ ...base().audience, mode: "contacts", contactIds: ["c"] }),
    ).toEqual({ kind: "contacts", contactIds: ["c"] });
  });

  it("builds the request of each button", () => {
    expect(toCreateRequest(base(), "draft")).toEqual({
      name: "Black Friday",
      templateId: "t-1",
      audience: { kind: "filter" },
      abTest: null,
      action: "draft",
    });
    const scheduled = { ...base(), when: "schedule" as const, kind: "newTest" as const, abTestName: " Assunto " };
    expect(submitAction(scheduled)).toBe("schedule");
    expect(toCreateRequest(scheduled, "schedule")).toMatchObject({
      abTest: { name: "Assunto" },
      action: "schedule",
      scheduledAt: "2026-01-12T12:00:00.000Z",
    });
    expect(
      toCreateRequest({ ...base(), kind: "existingTest", abTestId: "x" }, "start")
        .abTest,
    ).toEqual({ id: "x" });
  });
});
