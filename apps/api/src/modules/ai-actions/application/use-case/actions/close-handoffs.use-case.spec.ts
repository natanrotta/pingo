import {
  ACCOUNT,
  agentHandoff,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";

describe("CloseHandoffsUseCase", () => {
  it("answers every handoff of the chat the user took, and only those", async () => {
    const { handoff, close, actions } = setupActions();
    await handoff.execute(agentHandoff());
    await handoff.execute(
      agentHandoff({ description: { title: "Outro", chatId: "chat-2" } }),
    );

    expect(
      await close.execute({
        accountId: ACCOUNT,
        target: { chatId: "chat-1" },
        userId: "user-1",
        via: "whatsapp",
      }),
    ).toBe(1);
    expect(actions.rows.map((row) => [row.chatId, row.status])).toEqual([
      ["chat-1", "handoff_assumed"],
      ["chat-2", "handoff_open"],
    ]);
    expect(actions.rows[0]).toMatchObject({
      decidedVia: "whatsapp",
      decidedBy: { id: "user-1" },
    });
  });

  it("closing never throws", async () => {
    const { close, actions } = setupActions();
    vi.spyOn(actions, "findOpenHandoffs").mockRejectedValue(new Error("down"));

    expect(
      await close.execute({
        accountId: ACCOUNT,
        target: { chatId: "chat-1" },
        userId: "user-1",
      }),
    ).toBe(0);
  });
});
