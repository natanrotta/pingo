import { makeAgent } from "@modules/ai-actions/test/agent.factory";
import {
  ACCOUNT,
  agentCall,
  agentHandoff,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";
import { INTERRUPTED_MS } from "./sweep-ai-actions.use-case";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

const setup = async () => {
  const base = setupActions();
  const { actionId: id } = await base.run.execute(
    agentCall({
      agent: makeAgent({ policy: { send_message: "approval" } }),
    }),
  );
  base.noticed.mockClear();
  const row = base.actions.rows[0]!;
  const approve = () =>
    base.decide.execute({
      accountId: ACCOUNT,
      userId: "user-1",
      actionId: id,
      decision: "approved",
    });
  const sweepAfter = (ms: number) =>
    base.sweep.execute(new Date(Date.now() + ms));
  const types = () => base.actions.events.get(id)?.map(({ type }) => type);
  return { ...base, id, row, approve, sweepAfter, types };
};

describe("SweepAiActionsUseCase", () => {
  it("a request nobody answers in 72 hours expires, and its agent is told", async () => {
    const { actions, id, row, sweepAfter, told, types, noticed, handoff } =
      await setup();
    await handoff.execute(agentHandoff());
    await sweepAfter(72 * HOUR - MINUTE);
    expect(row.status).toBe("pending");
    expect(told).not.toHaveBeenCalled();

    noticed.mockClear();
    await sweepAfter(72 * HOUR);
    expect(row.status).toBe("expired");
    expect(types()).toEqual(["requested", "expired"]);
    expect(told).toHaveBeenCalledExactlyOnceWith(ACCOUNT, id);
    expect(noticed).not.toHaveBeenCalled();
    expect(actions.logged.at(-1)).toMatchObject({
      type: "action.decided",
      payload: { outcome: "expired", via: null },
      origin: { actor: null, source: "system" },
    });
    // A handoff waits for as long as it takes.
    expect(actions.rows[1]?.status).toBe("handoff_open");
  });

  it("tells the agent of a decision whose job was lost", async () => {
    const { actions, id, sweepAfter, told } = await setup();
    actions.untold = [{ accountId: ACCOUNT, id }];
    await sweepAfter(0);
    expect(told).toHaveBeenCalledExactlyOnceWith(ACCOUNT, id);
  });

  it("goes on past an action it cannot move", async () => {
    const { actions, approve, asked, row, sweepAfter, run } = await setup();
    await approve();
    asked.mockClear();
    await run.execute(
      agentCall({
        agent: makeAgent({ policy: { send_message: "approval" } }),
        args: { chatId: "chat-1", text: "Outra" },
      }),
    );
    Object.assign(actions.rows[1]!, { expiresAt: new Date(0) });
    vi.spyOn(actions, "transition").mockRejectedValue(new Error("broken row"));

    await sweepAfter(MINUTE);
    expect(asked).toHaveBeenCalledExactlyOnceWith({
      accountId: ACCOUNT,
      id: row.id,
    });
  });

  it("asks again for the run of what was approved, when it was lost", async () => {
    const { id, approve, asked, sweepAfter, row } = await setup();
    await approve();
    asked.mockClear();
    await sweepAfter(0);
    expect(asked).not.toHaveBeenCalled();
    await sweepAfter(MINUTE);
    expect(asked).toHaveBeenCalledExactlyOnceWith({ accountId: ACCOUNT, id });
    expect(row.status).toBe("approved");
  });

  it("asks a person about one that stopped midway, and runs nothing", async () => {
    const { id, approve, asked, sweepAfter, row, told, noticed, types } =
      await setup();
    await approve();
    asked.mockClear();
    Object.assign(row, { status: "executing", runAt: new Date() });
    await sweepAfter(INTERRUPTED_MS - MINUTE);
    expect(row.status).toBe("executing");
    await sweepAfter(INTERRUPTED_MS);
    expect(row.status).toBe("unconfirmed");
    expect(types()?.at(-1)).toBe("interrupted");
    expect(noticed).toHaveBeenCalledExactlyOnceWith(ACCOUNT, id, "failure");
    expect(asked).not.toHaveBeenCalled();
    // Nobody knows how it went: there is nothing to tell the agent.
    expect(told).not.toHaveBeenCalled();
  });

  it("settles what the version before the queue left as approved", async () => {
    const ran = await setup();
    await ran.approve();
    ran.row.runAt = null;
    await ran.actions.addEvent(ACCOUNT, ran.id, "executed");
    await ran.sweepAfter(INTERRUPTED_MS);
    expect(ran.row.status).toBe("executed");
    expect(ran.told).toHaveBeenCalledOnce();

    const lost = await setup();
    await lost.approve();
    lost.row.runAt = null;
    await lost.sweepAfter(INTERRUPTED_MS);
    expect(lost.row.status).toBe("unconfirmed");
  });

  it("tells nothing of one somebody answered meanwhile", async () => {
    const { actions, sweepAfter, told } = await setup();
    vi.spyOn(actions, "transition").mockResolvedValue(null);
    await sweepAfter(72 * HOUR);
    expect(told).not.toHaveBeenCalled();
  });
});
