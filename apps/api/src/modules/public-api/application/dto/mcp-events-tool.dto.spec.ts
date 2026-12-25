import { EventsListArgsSchema, MAX_EVENTS_PAGE } from "./mcp-events-tool.dto";

const ID = "7b0a3c0e-58f4-4a55-9b5e-0c5a0e3a6c11";

describe("the arguments of events_list", () => {
  it("needs none, and takes every filter", () => {
    expect(EventsListArgsSchema.parse({})).toEqual({ limit: 50 });
    const all = {
      after: 0,
      types: ["deal.won"],
      contactId: ID,
      dealId: ID,
      batchId: ID,
      limit: MAX_EVENTS_PAGE,
    };
    expect(EventsListArgsSchema.parse(all)).toEqual(all);
  });

  it.each([
    { after: -1 },
    { after: 1.5 },
    { types: [] },
    { types: ["batch.completed"] },
    { contactId: "ana" },
    { limit: MAX_EVENTS_PAGE + 1 },
    { cursor: 3 },
  ])("refuses %o", (args) => {
    expect(EventsListArgsSchema.safeParse(args).success).toBe(false);
  });
});
