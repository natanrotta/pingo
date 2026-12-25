import { AccountEvent, type AccountEventProps } from "./account-event.entity";

const props: AccountEventProps = {
  id: "e1",
  accountId: "a",
  type: "deal.won",
  dealId: "d1",
  contactId: "c1",
  origin: { actor: { type: "agent", agentId: "ag" }, source: "mcp" },
  payload: {},
  occurredAt: new Date("2026-12-08T10:00:00.000Z"),
  author: { type: "agent", id: "ag", name: "SDR", color: 2 },
  pipelineName: "Inbound",
};

describe("AccountEvent", () => {
  it("is read as a line: who did it by name, and never whose account it is", () => {
    expect(new AccountEvent(props).toJSON()).toEqual({
      id: "e1",
      type: "deal.won",
      actor: { type: "agent", id: "ag", name: "SDR", color: 2 },
      source: "mcp",
      aiActionId: null,
      pipelineName: "Inbound",
      payload: {},
      occurredAt: "2026-12-08T10:00:00.000Z",
    });
  });

  it("carries the agent's action it came from", () => {
    const origin = { ...props.origin, aiActionId: "act", batchId: "b" };
    expect(new AccountEvent({ ...props, origin }).toJSON()).toMatchObject({
      aiActionId: "act",
    });
  });
});
