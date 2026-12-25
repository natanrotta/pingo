import type { AgentWork } from "@modules/ai-actions/domain/entity/agent-work.entity";
import {
  mockAgentQueueJobs,
  mockAgentWorksRepository,
} from "@modules/ai-actions/test/mock-agent-works.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { FinishAgentWorkUseCase } from "./finish-agent-work.use-case";

const queue = { accountId: "a", agentId: "g" };
const input = { ...queue, workId: "w", summary: "Respondi o cliente" };

const setup = () => {
  const works = mockAgentWorksRepository();
  const jobs = mockAgentQueueJobs();
  return { works, jobs, sut: new FinishAgentWorkUseCase(works, jobs) };
};
const inState = (state: string) => ({ state }) as AgentWork;

describe("FinishAgentWorkUseCase", () => {
  it("ends the work, and lets the next one of its subject go", async () => {
    const { works, jobs, sut } = setup();
    await sut.execute(input);
    expect(works.finish).toHaveBeenCalledExactlyOnceWith(
      queue,
      "w",
      "Respondi o cliente",
    );
    expect(jobs.dispatch).toHaveBeenCalledExactlyOnceWith(queue);
  });

  it("said twice, it is once", async () => {
    const { works, jobs, sut } = setup();
    works.finish.mockResolvedValue(false);
    works.findById.mockResolvedValue(inState("done"));
    await expect(sut.execute(input)).resolves.toBeUndefined();
    expect(jobs.dispatch).not.toHaveBeenCalled();
  });

  it("refuses a work it was not given, and does not know another's", async () => {
    const { works, sut } = setup();
    works.finish.mockResolvedValue(false);
    works.findById.mockResolvedValue(inState("queued"));
    await expect(sut.execute(input)).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.AGENT_WORK_NOT_GIVEN,
    });
    works.findById.mockResolvedValue(null);
    await expect(sut.execute(input)).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.AGENT_WORK_NOT_FOUND,
    });
  });
});
