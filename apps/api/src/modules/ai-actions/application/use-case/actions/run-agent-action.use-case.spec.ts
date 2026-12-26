import { makeAgent } from "@modules/ai-actions/test/agent.factory";
import {
  ACCOUNT,
  agentCall,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";
import { ErrorCodes } from "@shared/error/error-codes";
import { dedupeHashOf } from "./run-agent-action.use-case";

describe("RunAgentActionUseCase", () => {
  it("runs a direct action, takes the chat and records it", async () => {
    const { run, actions, work } = setupActions();
    const input = agentCall();
    const outcome = await run.execute(input);

    expect(outcome).toMatchObject({
      status: "executed",
      result: { id: "message-1" },
    });
    expect(work.chats.get("chat-1")).toEqual({
      type: "agent",
      agentId: "agent-1",
    });
    expect(input.execute).toHaveBeenCalledWith({
      actor: { type: "agent", agentId: "agent-1" },
      source: "mcp",
      aiActionId: outcome.actionId,
    });
    const [row] = actions.rows;
    expect(row).toMatchObject({
      id: outcome.actionId,
      status: "executed",
      mode: "direct",
      title: "Enviar mensagem",
      chatId: "chat-1",
      targetLabel: "Ana",
      tokenId: "token-1",
    });
    expect(actions.events.get(row!.id)!.map((event) => event.type)).toEqual([
      "requested",
      "executed",
    ]);
  });

  it("refuses and records an action the policy blocks", async () => {
    const { run, actions, work } = setupActions();
    const input = agentCall({
      agent: makeAgent({ policy: { send_message: "blocked" } }),
    });

    await expect(run.execute(input)).rejects.toMatchObject({
      code: ErrorCodes.AGENT_ACTION_BLOCKED,
    });
    expect(input.execute).not.toHaveBeenCalled();
    expect(work.chats.size).toBe(0);
    expect(actions.rows[0]).toMatchObject({ status: "blocked" });
  });

  it("refuses and records a write in a chat that is with someone else", async () => {
    const { run, actions, work } = setupActions();
    work.chats.set("chat-1", { type: "user", userId: "user-1" });
    const input = agentCall();

    await expect(run.execute(input)).rejects.toMatchObject({
      code: ErrorCodes.AGENT_NOT_ASSIGNEE,
    });
    expect(input.execute).not.toHaveBeenCalled();
    expect(actions.rows[0]).toMatchObject({
      status: "blocked",
      error: "It is with someone else",
    });
  });

  it("records nothing when the call cannot be described", async () => {
    const { run, actions } = setupActions();
    const input = agentCall({
      describe: async () => {
        throw new Error("Chat not found");
      },
    });

    await expect(run.execute(input)).rejects.toThrow("Chat not found");
    expect(actions.rows).toHaveLength(0);
  });

  it("records a failure, tells the deal's history and rethrows", async () => {
    const { run, actions, work } = setupActions();
    const input = agentCall({
      kind: "move_deal",
      describe: async () => ({ title: "Mover negócio", dealId: "deal-1" }),
      execute: vi.fn(async () => {
        throw new Error("Stage not found");
      }),
    });

    await expect(run.execute(input)).rejects.toThrow("Stage not found");
    const [row] = actions.rows;
    expect(row).toMatchObject({ status: "failed", error: "Stage not found" });
    expect(actions.logged).toEqual([
      expect.objectContaining({
        accountId: ACCOUNT,
        dealId: "deal-1",
        type: "action.failed",
        origin: {
          actor: { type: "agent", agentId: input.agent.id },
          source: "mcp",
          aiActionId: row!.id,
        },
        payload: {
          kind: "move_deal",
          title: "Mover negócio",
        },
      }),
    ]);
  });

  it("does not run an action that asks for approval", async () => {
    const { run, actions, work } = setupActions();
    const input = agentCall({
      agent: makeAgent({ policy: { move_deal: "approval" } }),
      kind: "move_deal",
      reason: "  O cliente pediu  ",
      describe: async () => ({ title: "Mover negócio", dealId: "deal-1" }),
    });
    const outcome = await run.execute(input);

    expect(outcome).toMatchObject({ status: "pending", duplicate: false });
    expect(input.execute).not.toHaveBeenCalled();
    expect(actions.rows[0]).toMatchObject({
      status: "pending",
      mode: "approval",
      reason: "O cliente pediu",
      args: input.args,
    });
    expect(actions.logged).toEqual([
      expect.objectContaining({
        dealId: "deal-1",
        type: "action.requested",
        payload: { kind: "move_deal", title: "Mover negócio" },
      }),
    ]);
  });

  it("asks for the WhatsApp notice of a new request, once, and of a failure", async () => {
    const { run, noticed, actions } = setupActions();
    const asking = () =>
      agentCall({
        agent: makeAgent({ policy: { move_deal: "approval" } }),
        kind: "move_deal",
        describe: async () => ({ title: "Mover negócio", dealId: "deal-1" }),
      });
    const { actionId } = await run.execute(asking());
    // The same request again is the one that already waits: no second notice.
    await run.execute(asking());
    expect(noticed).toHaveBeenCalledExactlyOnceWith(
      ACCOUNT,
      actionId,
      "approval",
    );

    noticed.mockClear();
    // A direct action that ran is no news.
    await run.execute(agentCall());
    expect(noticed).not.toHaveBeenCalled();

    await expect(
      run.execute(
        agentCall({
          args: { chat_id: "chat-1", text: "Outra" },
          execute: vi.fn(async () => {
            throw new Error("offline");
          }),
        }),
      ),
    ).rejects.toThrow("offline");
    expect(noticed).toHaveBeenCalledExactlyOnceWith(
      ACCOUNT,
      actions.rows.at(-1)!.id,
      "failure",
    );
  });

  it("asks first for an action that can never be direct, whatever the policy says", async () => {
    const { run, actions } = setupActions();
    for (const kind of [
      "webhooks",
      "disconnect_device",
      "delete_contacts",
    ] as const) {
      const input = agentCall({
        agent: makeAgent({ policy: { [kind]: "direct" } }),
        kind,
        args: { kind },
        describe: async () => ({ title: kind }),
      });

      expect(await run.execute(input)).toMatchObject({ status: "pending" });
      expect(input.execute).not.toHaveBeenCalled();
    }
    expect(actions.rows.map(({ status, mode }) => [status, mode])).toEqual([
      ["pending", "approval"],
      ["pending", "approval"],
      ["pending", "approval"],
    ]);
  });

  it("keeps one pending request when the same thing is asked again", async () => {
    const { run, actions } = setupActions();
    const input = agentCall({
      agent: makeAgent({ policy: { send_message: "approval" } }),
    });
    const first = await run.execute(input);
    const second = await run.execute(input);

    expect(second).toMatchObject({
      status: "pending",
      actionId: first.actionId,
      duplicate: true,
    });
    expect(actions.rows).toHaveLength(1);
  });

  it("nor runs twice what was approved and is not done yet", async () => {
    const { run, actions } = setupActions();
    const input = agentCall({
      agent: makeAgent({ policy: { send_message: "approval" } }),
    });
    const { actionId } = await run.execute(input);
    for (const status of ["approved", "executing", "unconfirmed"] as const) {
      actions.rows[0]!.status = status;
      expect(await run.execute(input)).toMatchObject({
        actionId,
        duplicate: true,
      });
    }
    // Done: the same thing may be wanted again.
    actions.rows[0]!.status = "executed";
    expect(await run.execute(input)).toMatchObject({ duplicate: false });
  });

  it("asks first when one direct call changes too many things", async () => {
    const { run } = setupActions();
    const input = agentCall({
      describe: async () => ({ title: "Aplicar tag", itemCount: 51 }),
    });

    expect(await run.execute(input)).toMatchObject({ status: "pending" });
    expect(input.execute).not.toHaveBeenCalled();
  });

  it("still answers when the history cannot be written", async () => {
    const { run, actions } = setupActions();
    vi.spyOn(actions, "create").mockRejectedValue(new Error("db down"));

    expect(await run.execute(agentCall())).toMatchObject({
      status: "executed",
    });
  });
});

describe("RunAgentActionUseCase for a work of the queue", () => {
  const work = { workId: "work-1", call: "call-1" };

  it("runs the same call once, at the same time too", async () => {
    const { run, actions } = setupActions();
    const execute = vi.fn(async () => ({ id: "message-1" }));
    const call = () => run.execute(agentCall({ work, execute }));
    const both = await Promise.all([call(), call()]);
    const later = await call();

    expect(execute).toHaveBeenCalledTimes(1);
    expect(both.map(({ status }) => status).sort()).toEqual([
      "executed",
      "repeated",
    ]);
    expect(later).toMatchObject({
      status: "repeated",
      action: { status: "executed", result: { id: "message-1" } },
    });
    expect(actions.rows).toHaveLength(1);
    expect(actions.rows[0]).toMatchObject({
      status: "executed",
      mode: "direct",
      workId: "work-1",
    });
  });

  it("a call that failed can be made again", async () => {
    const { run, actions } = setupActions();
    const execute = vi
      .fn()
      .mockRejectedValueOnce(new Error("Channel is off"))
      .mockResolvedValue({ id: "message-1" });
    const call = () => run.execute(agentCall({ work, execute }));

    await expect(call()).rejects.toThrow("Channel is off");
    expect(actions.rows[0]).toMatchObject({
      status: "failed",
      error: "Channel is off",
    });
    expect(await call()).toMatchObject({ status: "executed" });
  });

  it("one that stopped midway is asked about, and not made again", async () => {
    const { run, actions, sweep } = setupActions();
    const execute = vi.fn(() => new Promise<never>(() => undefined));
    void run.execute(agentCall({ work, execute }));
    await vi.waitFor(() => expect(execute).toHaveBeenCalled());
    actions.rows[0]!.runAt = new Date(0);
    await sweep.execute();

    expect(actions.rows[0]).toMatchObject({ status: "unconfirmed" });
    expect(await run.execute(agentCall({ work, execute }))).toMatchObject({
      status: "repeated",
      action: { status: "unconfirmed" },
    });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("asks once, and the request says which work it is for", async () => {
    const { run, actions } = setupActions();
    const agent = makeAgent({ policy: { send_message: "approval" } });
    const first = await run.execute(agentCall({ agent, work }));
    const again = await run.execute(agentCall({ agent, work }));

    expect(again).toMatchObject({
      status: "pending",
      actionId: first.actionId,
    });
    expect(actions.rows).toHaveLength(1);
    expect(actions.rows[0]).toMatchObject({ workId: "work-1" });
  });
});

describe("dedupeHashOf", () => {
  it("ignores the order of the keys and undefined values", () => {
    expect(dedupeHashOf("k", { a: 1, b: [1, { c: 2, d: undefined }] })).toBe(
      dedupeHashOf("k", { b: [1, { c: 2 }], a: 1 }),
    );
    expect(dedupeHashOf("k", { a: 1 })).not.toBe(dedupeHashOf("k", { a: 2 }));
    expect(dedupeHashOf("k", { a: 1 })).not.toBe(dedupeHashOf("j", { a: 1 }));
  });
});
