import type { AgentWork } from "@modules/ai-actions/domain/entity/agent-work.entity";
import type { AgentProps } from "@modules/ai-actions/domain/entity/agent.entity";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import {
  mockAgentQueueJobs,
  mockAgentWorksRepository,
} from "@modules/ai-actions/test/mock-agent-works.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { mockLoggerProvider } from "@test/mocks";
import { ResendAgentWorkUseCase } from "./resend-agent-work.use-case";

const setup = (overrides: Partial<AgentProps> = {}) => {
  const agents = new InMemoryAgentsRepository();
  const agent = agents.seed(overrides);
  const works = mockAgentWorksRepository();
  works.findById.mockResolvedValue({
    toJSON: () => ({ id: "w", status: "queued" }),
  } as unknown as AgentWork);
  const jobs = mockAgentQueueJobs();
  const sut = new ResendAgentWorkUseCase(
    agents,
    works,
    jobs,
    mockLoggerProvider(),
  );
  const queue = { accountId: agent.accountId, agentId: agent.id };
  return {
    works,
    jobs,
    queue,
    sut,
    input: { ...queue, userId: "u", workId: "w" },
  };
};

describe("ResendAgentWorkUseCase", () => {
  it("puts it back in the queue and asks for it to go", async () => {
    const { works, jobs, queue, sut, input } = setup();
    expect(await sut.execute(input)).toMatchObject({ status: "queued" });
    expect(works.resend).toHaveBeenCalledExactlyOnceWith(queue, "w");
    expect(jobs.dispatch).toHaveBeenCalledExactlyOnceWith(queue);
  });

  it("one that is already going stays as it is", async () => {
    const { works, jobs, sut, input } = setup();
    works.resend.mockResolvedValue(false);
    expect(await sut.execute(input)).toMatchObject({ id: "w" });
    expect(jobs.dispatch).not.toHaveBeenCalled();
  });

  it.each([
    { queuePaused: { at: new Date(), reason: "manual" as const } },
    { active: false },
  ])("refuses while the agent takes nothing", async (overrides) => {
    const { works, sut, input } = setup(overrides);
    await expect(sut.execute(input)).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.AGENT_QUEUE_PAUSED,
    });
    expect(works.resend).not.toHaveBeenCalled();
  });

  it("does not know another account's agent, nor a work of another agent", async () => {
    const { works, sut, input } = setup();
    await expect(
      sut.execute({ ...input, accountId: "other" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AGENT_NOT_FOUND });
    works.findById.mockResolvedValue(null);
    await expect(sut.execute(input)).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.AGENT_WORK_NOT_FOUND,
    });
  });
});
