import {
  ACCOUNT,
  agentHandoff,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";
import { ErrorCodes } from "@shared/error/error-codes";

describe("OpenHandoffUseCase", () => {
  it("opens one pending handoff and keeps the chat with the agent", async () => {
    const { handoff, actions, work, summary } = setupActions();
    const first = await handoff.execute(agentHandoff());
    const second = await handoff.execute(agentHandoff());

    expect(first.duplicate).toBe(false);
    expect(second).toMatchObject({ actionId: first.actionId, duplicate: true });
    expect(actions.rows).toHaveLength(1);
    expect(actions.rows[0]).toMatchObject({
      kind: "handoff",
      mode: "handoff",
      status: "handoff_open",
      reason: "Pediu um humano",
    });
    expect(work.chats.get("chat-1")).toEqual({
      type: "agent",
      agentId: "agent-1",
    });
    expect(await summary.execute(ACCOUNT)).toEqual({ pending: 1 });
  });

  it("asks for the WhatsApp notice of a handoff that opened, not of one that already waits", async () => {
    const { handoff, noticed } = setupActions();
    const { actionId } = await handoff.execute(agentHandoff());
    await handoff.execute(agentHandoff());
    expect(noticed).toHaveBeenCalledExactlyOnceWith(
      ACCOUNT,
      actionId,
      "handoff",
    );
  });

  it("keeps one handoff when the same call runs twice at once", async () => {
    const { handoff, actions, noticed } = setupActions();
    const first = await handoff.execute(agentHandoff());
    // The second call read before the first one wrote, and the database
    // refused its row.
    vi.spyOn(actions, "findOpenHandoffs").mockResolvedValueOnce([]);
    vi.spyOn(actions, "create").mockResolvedValueOnce(null);

    expect(await handoff.execute(agentHandoff())).toMatchObject({
      actionId: first.actionId,
      duplicate: true,
    });
    expect(actions.rows).toHaveLength(1);
    expect(noticed).toHaveBeenCalledOnce();
  });

  it("refuses to pass on a chat that is not the agent's", async () => {
    const { handoff, actions, work } = setupActions();
    work.chats.set("chat-1", { type: "agent", agentId: "agent-2" });

    await expect(handoff.execute(agentHandoff())).rejects.toMatchObject({
      code: ErrorCodes.AGENT_NOT_ASSIGNEE,
    });
    expect(actions.rows).toHaveLength(0);
  });
});
