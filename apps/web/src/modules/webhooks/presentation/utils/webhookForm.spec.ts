import { describe, expect, it } from "vitest";
import { ACCOUNT_EVENT_TYPES } from "@pingo/shared-types";
import {
  groupEvents,
  toWebhookForm,
  toWebhookInput,
  webhookValidators,
  type WebhookForm,
} from "./webhookForm";

const form = (overrides: Partial<WebhookForm> = {}): WebhookForm => ({
  url: " https://a.io/hook ",
  eventTypes: ["deal.won"],
  scope: "all",
  pipelineIds: [],
  ...overrides,
});

describe("webhookForm", () => {
  it("opens what is saved, and starts empty with nothing", () => {
    expect(toWebhookForm(null)).toEqual({
      url: "",
      eventTypes: [],
      scope: "all",
      pipelineIds: [],
    });
    expect(
      toWebhookForm({
        id: "w1",
        url: "https://a.io",
        eventTypes: ["deal.won"],
        pipelineIds: ["p1"],
        paused: null,
        failed: 0,
        createdAt: "",
      }),
    ).toMatchObject({ scope: "selected", pipelineIds: ["p1"] });
  });

  it("sends the pipelines only when they filter something", () => {
    const chosen = { scope: "selected", pipelineIds: ["p1"] } as const;
    const send = (overrides: Partial<WebhookForm>) =>
      toWebhookInput(form(overrides)).pipelineIds;
    expect(toWebhookInput(form()).url).toBe("https://a.io/hook");
    expect(send({ ...chosen, pipelineIds: ["p1"] })).toEqual(["p1"]);
    expect(send({ scope: "all", pipelineIds: ["p1"] })).toEqual([]);
    expect(
      send({
        scope: "selected",
        pipelineIds: ["p1"],
        eventTypes: ["contact.created"],
      }),
    ).toEqual([]);
  });

  it("asks for an https URL, an event and the chosen pipelines", () => {
    const { url, eventTypes, pipelineIds } = webhookValidators;
    expect(url!("", form())).toBe("invalid_url");
    expect(url!("http://a.io", form())).toBe("invalid_url");
    expect(url!("https://a.io", form())).toBeNull();
    expect(eventTypes!([], form())).toBe("required");
    expect(pipelineIds!([], form({ scope: "selected" }))).toBe("required");
    expect(pipelineIds!([], form())).toBeNull();
  });

  it("groups every event by what it is about", () => {
    const groups = groupEvents(ACCOUNT_EVENT_TYPES);
    expect(groups.map(({ kind }) => kind)).toEqual([
      "contact",
      "deal",
      "chat",
      "agent",
    ]);
    expect(groups.flatMap(({ types }) => types)).toHaveLength(
      ACCOUNT_EVENT_TYPES.length,
    );
    expect(groupEvents(["deal.won"])).toEqual([
      { kind: "deal", types: ["deal.won"] },
    ]);
  });
});
