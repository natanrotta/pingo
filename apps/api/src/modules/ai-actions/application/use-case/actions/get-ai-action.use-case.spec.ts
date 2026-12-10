import {
  ACCOUNT,
  agentCall,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";
import { makeAgent } from "@modules/ai-actions/test/agent.factory";
import { setupNotices } from "@modules/ai-actions/test/notices-harness";
import { ErrorCodes } from "@shared/error/error-codes";

describe("GetAiActionUseCase", () => {
  it("an agent reads only what it asked for", async () => {
    const { run, get } = setupActions();
    const { actionId } = await run.execute(agentCall());

    expect(
      await get.execute({ accountId: ACCOUNT, actionId, agentId: "agent-1" }),
    ).toMatchObject({ id: actionId, events: expect.any(Array) });
    await expect(
      get.execute({ accountId: ACCOUNT, actionId, agentId: "agent-2" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AI_ACTION_NOT_FOUND });
  });

  it("answers not found for another account", async () => {
    const { run, get } = setupActions();
    const { actionId } = await run.execute(agentCall());

    await expect(
      get.execute({ accountId: "other", actionId }),
    ).rejects.toMatchObject({ code: ErrorCodes.AI_ACTION_NOT_FOUND });
  });

  it("says what approving does, in the account's language (D22)", async () => {
    const { run, get, channel, builder } = await setupNotices();
    const { actionId } = await run.execute(
      agentCall({
        agent: makeAgent({ policy: { send_message: "approval" } }),
      }),
    );
    expect(
      (await get.execute({ accountId: ACCOUNT, actionId })).approvalEffect,
    ).toBe("A mensagem é enviada no chat.");

    channel.language = "en";
    expect(
      (await get.execute({ accountId: ACCOUNT, actionId })).approvalEffect,
    ).toBe(builder.effectOf("send_message", "en"));
    expect(builder.effectOf("send_message", "en")).not.toBe(
      "A mensagem é enviada no chat.",
    );
  });
});
