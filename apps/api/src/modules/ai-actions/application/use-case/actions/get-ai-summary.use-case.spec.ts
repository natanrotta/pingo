import { makeAgent } from "@modules/ai-actions/test/agent.factory";
import {
  ACCOUNT,
  agentCall,
  agentHandoff,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";

describe("GetAiSummaryUseCase", () => {
  it("counts the approvals and the handoffs that wait, per account", async () => {
    const { run, handoff, summary } = setupActions();
    await run.execute(agentCall());
    await run.execute(
      agentCall({ agent: makeAgent({ policy: { send_message: "approval" } }) }),
    );
    await handoff.execute(agentHandoff());

    expect(await summary.execute(ACCOUNT)).toEqual({ pending: 2 });
    expect(await summary.execute("other")).toEqual({ pending: 0 });
  });
});
