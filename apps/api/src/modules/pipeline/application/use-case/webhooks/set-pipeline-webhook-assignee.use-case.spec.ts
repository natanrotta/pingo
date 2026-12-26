import { fakeLeadAssignees } from "@modules/pipeline/test/fake-lead-assignees";
import { InMemoryPipelineWebhooksRepository } from "@modules/pipeline/test/in-memory-pipeline-webhooks.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { fakeContentCipher } from "@test/mocks";
import { SetPipelineWebhookAssigneeUseCase } from "./set-pipeline-webhook-assignee.use-case";

const SDR = { type: "agent" as const, agentId: "ag-1" };
const ANA = { type: "user" as const, userId: "u-1" };

describe("SetPipelineWebhookAssigneeUseCase", () => {
  const setup = () => {
    const webhooks = new InMemoryPipelineWebhooksRepository();
    const assignees = fakeLeadAssignees();
    const { id } = webhooks.seed({ accountId: "a" });
    const sut = new SetPipelineWebhookAssigneeUseCase(
      webhooks,
      assignees,
      fakeContentCipher(),
    );
    return { webhooks, assignees, id, sut };
  };

  it("gives the leads to an agent, to a member or to nobody", async () => {
    const { sut, id, assignees } = setup();
    const set = (assignee: typeof SDR | typeof ANA | null) =>
      sut.execute({ accountId: "a", id, assignee });
    expect((await set(SDR)).assignee).toMatchObject({ id: "ag-1" });
    expect((await set(ANA)).assignee).toMatchObject({ id: "u-1" });
    expect((await set(null)).assignee).toBeNull();
    expect(assignees.isAvailable).toHaveBeenCalledTimes(2);
    expect(assignees.isAvailable).toHaveBeenCalledWith("a", SDR);
  });

  it("refuses one that is off, gone or of another account", async () => {
    const { sut, id, assignees, webhooks } = setup();
    assignees.isAvailable.mockResolvedValue(false);
    await expect(
      sut.execute({ accountId: "a", id, assignee: SDR }),
    ).rejects.toMatchObject({ code: ErrorCodes.AGENT_NOT_FOUND });
    await expect(
      sut.execute({ accountId: "a", id, assignee: ANA }),
    ).rejects.toMatchObject({ code: ErrorCodes.USER_NOT_FOUND });
    expect(webhooks.rows.get(id)?.assignee).toBeNull();
  });

  it("is 404 for another account's webhook", async () => {
    const { sut, id } = setup();
    await expect(
      sut.execute({ accountId: "b", id, assignee: null }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_WEBHOOK_NOT_FOUND });
  });
});
