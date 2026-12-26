import { ACCOUNT_EVENT_TYPES, sampleAccountEvent } from "@pingo/shared-types";
import { eventPayload } from "./event-contract";

it.each(ACCOUNT_EVENT_TYPES)(
  "can read the published example for %s",
  (type) => {
    expect(eventPayload(type, sampleAccountEvent(type).data)).not.toBeNull();
  },
);
it("rejects missing fields and strips unknown keys", () => {
  expect(eventPayload("deal.assigned", {})).toBeNull();
  expect(
    eventPayload("deal.won", { contactId: "other", token: "secret" }),
  ).toEqual({});
});
