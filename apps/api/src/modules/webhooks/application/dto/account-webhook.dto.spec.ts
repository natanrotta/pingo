import { ACCOUNT_EVENT_TYPES } from "@pingo/shared-types";
import {
  CreateAccountWebhookDTOSchema,
  EventOperationsQuerySchema,
  TestAccountWebhookDTOSchema,
  UpdateAccountWebhookDTOSchema,
} from "./account-webhook.dto";

const PIPELINE = "3f0c2a5e-0000-4000-8000-000000000003";
const body = { url: "https://e.com/hook", eventTypes: ["deal.won"] };

describe("the bodies of the account's webhooks", () => {
  it("takes a URL and its events, of every pipeline by default", () => {
    expect(CreateAccountWebhookDTOSchema.parse(body)).toEqual({
      ...body,
      pipelineIds: [],
    });
    expect(
      CreateAccountWebhookDTOSchema.parse({
        ...body,
        eventTypes: ["deal.won", "deal.lost", "deal.won"],
        pipelineIds: [PIPELINE, PIPELINE],
      }),
    ).toMatchObject({
      eventTypes: ["deal.won", "deal.lost"],
      pipelineIds: [PIPELINE],
    });
    expect(
      CreateAccountWebhookDTOSchema.safeParse({
        ...body,
        eventTypes: ACCOUNT_EVENT_TYPES,
      }).success,
    ).toBe(true);
  });

  it.each([
    { ...body, url: "http://e.com/hook" },
    { ...body, eventTypes: [] },
    { ...body, eventTypes: ["deal.exploded"] },
    { ...body, pipelineIds: ["p1"] },
    { ...body, secret: "mine" },
  ])("refuses %o", (input) => {
    expect(CreateAccountWebhookDTOSchema.safeParse(input).success).toBe(false);
  });

  it("changes one thing at least, and never the secret", () => {
    const { success } = UpdateAccountWebhookDTOSchema.safeParse({});
    expect(success).toBe(false);
    expect(UpdateAccountWebhookDTOSchema.parse({ paused: false })).toEqual({
      paused: false,
    });
    expect(
      UpdateAccountWebhookDTOSchema.safeParse({ secret: "x" }).success,
    ).toBe(false);
  });

  it("tests one event of the catalogue", () => {
    expect(
      TestAccountWebhookDTOSchema.safeParse({ eventType: "deal.won" }).success,
    ).toBe(true);
    expect(
      TestAccountWebhookDTOSchema.safeParse({ eventType: "batch.completed" })
        .success,
    ).toBe(false);
  });
});

it("accepts only a complete operations cursor and never a tenant from the client", () => {
  const query = {
    view: "queue",
    eventId: "evt_1",
    before: new Date().toISOString(),
    beforeId: "d1",
  };
  expect(EventOperationsQuerySchema.parse(query)).toEqual(query);
  for (const bad of [
    { accountId: "other" },
    { beforeId: undefined },
    { before: "invalid" },
    { view: "private" },
  ]) {
    expect(
      EventOperationsQuerySchema.safeParse({ ...query, ...bad }).success,
    ).toBe(false);
  }
});
