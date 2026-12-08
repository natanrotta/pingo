import {
  ACCOUNT,
  agentCall,
  agentHandoff,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";
import { ErrorCodes } from "@shared/error/error-codes";

describe("ListAiActionsUseCase", () => {
  it("splits what waits from the history and pages the newest first", async () => {
    const { run, handoff, list } = setupActions();
    await run.execute(agentCall());
    await run.execute(agentCall({ args: { text: "2" } }));
    await handoff.execute(agentHandoff());

    const pending = await list.execute({
      accountId: ACCOUNT,
      tab: "pending",
      limit: 30,
    });
    expect(pending.items.map((item) => item.status)).toEqual(["handoff_open"]);

    const first = await list.execute({
      accountId: ACCOUNT,
      tab: "history",
      limit: 1,
    });
    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).not.toBeNull();
    const second = await list.execute({
      accountId: ACCOUNT,
      tab: "history",
      limit: 1,
      cursor: first.nextCursor!,
    });
    expect(second.items).toHaveLength(1);
    expect(second.items[0]!.id).not.toBe(first.items[0]!.id);
    expect(second.nextCursor).toBeNull();
  });

  it("filters by agent, kind, text and period", async () => {
    const { run, list } = setupActions();
    await run.execute(agentCall());
    await run.execute(
      agentCall({
        kind: "move_deal",
        describe: async () => ({ title: "Mover negócio", dealId: "deal-1" }),
      }),
    );
    const history = { accountId: ACCOUNT, tab: "history" as const, limit: 30 };

    expect(
      (await list.execute({ ...history, kinds: ["move_deal"] })).items,
    ).toHaveLength(1);
    expect(
      (await list.execute({ ...history, search: "mensagem" })).items,
    ).toHaveLength(1);
    expect(
      (await list.execute({ ...history, agentIds: ["agent-9"] })).items,
    ).toHaveLength(0);
    expect(
      (await list.execute({ ...history, to: "2026-01-01T00:00:00.000Z" }))
        .items,
    ).toHaveLength(0);
  });

  it("lists the requests about one chat, or one deal", async () => {
    const { run, handoff, list } = setupActions();
    await handoff.execute(agentHandoff());
    await run.execute(
      agentCall({
        kind: "move_deal",
        describe: async () => ({ title: "Mover negócio", dealId: "deal-1" }),
      }),
    );
    const pending = { accountId: ACCOUNT, tab: "pending" as const, limit: 30 };
    const history = { ...pending, tab: "history" as const };

    expect(
      (await list.execute({ ...pending, chatId: "chat-1" })).items.map(
        (item) => item.status,
      ),
    ).toEqual(["handoff_open"]);
    expect(
      (await list.execute({ ...pending, chatId: "chat-2" })).items,
    ).toHaveLength(0);
    expect(
      (await list.execute({ ...history, dealId: "deal-1" })).items,
    ).toHaveLength(1);
    expect(
      (await list.execute({ ...history, dealId: "deal-2" })).items,
    ).toHaveLength(0);
  });

  it("refuses a cursor it did not give", async () => {
    const { list } = setupActions();

    await expect(
      list.execute({
        accountId: ACCOUNT,
        tab: "history",
        limit: 30,
        cursor: "x",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.BAD_REQUEST });
  });
});
