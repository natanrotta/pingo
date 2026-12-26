import {
  ACCOUNT,
  agentCall,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";
import { givenWork } from "@modules/ai-actions/test/mock-agent-works.repository";
import { ErrorCodes } from "@shared/error/error-codes";

const asked = {
  accountId: ACCOUNT,
  agentId: "agent-1",
  workId: "work-1",
  tool: "messages_send",
  args: { chatId: "chat-1", text: "Olá" },
};

describe("FindWorkCallUseCase", () => {
  it("refuses a work that is not in the agent's queue", async () => {
    const { findWorkCall, works } = setupActions();
    await expect(findWorkCall.execute(asked)).rejects.toMatchObject({
      code: ErrorCodes.AGENT_WORK_NOT_FOUND,
    });
    expect(works.findById).toHaveBeenCalledWith(
      { accountId: ACCOUNT, agentId: "agent-1" },
      "work-1",
    );
  });

  it("finds the same call of the same work, whatever the order of its data", async () => {
    const { findWorkCall, works, run } = setupActions();
    works.findById.mockResolvedValue(givenWork("work-1"));
    const first = await findWorkCall.execute(asked);
    expect(first.earlier).toBeNull();
    const { actionId } = await run.execute(agentCall({ work: first.work }));

    const again = await findWorkCall.execute({
      ...asked,
      args: { text: "Olá", chatId: "chat-1" },
    });
    expect(again.earlier?.id).toBe(actionId);
    for (const other of [
      { args: { chatId: "chat-1", text: "Oi" } },
      { tool: "chats_start" },
      { workId: "work-2" },
      { accountId: "other" },
    ]) {
      expect(
        (await findWorkCall.execute({ ...asked, ...other })).earlier,
      ).toBeNull();
    }
  });
});
