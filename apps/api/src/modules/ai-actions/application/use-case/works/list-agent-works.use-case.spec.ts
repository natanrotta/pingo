import { AgentWork } from "@modules/ai-actions/domain/entity/agent-work.entity";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import { mockAgentWorksRepository } from "@modules/ai-actions/test/mock-agent-works.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { ListAgentWorksUseCase } from "./list-agent-works.use-case";

const NOW = new Date("2026-12-25T12:00:00Z");
const work = (id: string) =>
  new AgentWork({
    id,
    subject: { type: "deal", id: "d1" },
    label: "Ana",
    state: "done",
    events: [],
    eventTypes: [],
    eventCount: 1,
    dueAt: NOW,
    attempts: 1,
    error: null,
    summary: null,
    actions: [],
    createdAt: NOW,
    deliveredAt: NOW,
    finishedAt: NOW,
  });

const setup = () => {
  const agents = new InMemoryAgentsRepository();
  const agent = agents.seed();
  const works = mockAgentWorksRepository();
  const queue = { accountId: agent.accountId, agentId: agent.id };
  return { works, queue, sut: new ListAgentWorksUseCase(agents, works) };
};

describe("ListAgentWorksUseCase", () => {
  it("reads a page, and the next one from where it stopped", async () => {
    const { works, queue, sut } = setup();
    works.list.mockResolvedValue({ items: [work("w2")], hasMore: true });
    const page = await sut.execute({ ...queue, open: false, limit: 1 });
    expect(page.items.map(({ id }) => id)).toEqual(["w2"]);
    expect(works.list).toHaveBeenCalledWith(queue, { open: false, limit: 1 });

    works.list.mockResolvedValue({ items: [work("w1")], hasMore: false });
    const last = await sut.execute({
      ...queue,
      cursor: page.nextCursor!,
      limit: 1,
    });
    expect(works.list).toHaveBeenLastCalledWith(queue, {
      cursor: { createdAt: NOW, id: "w2" },
      limit: 1,
    });
    expect(last.nextCursor).toBeNull();
  });

  it("reads with the modules of the connection, when there are some", async () => {
    const { works, queue, sut } = setup();
    await sut.execute({ ...queue, limit: 1, modules: ["PIPELINE"] });
    expect(works.list).toHaveBeenCalledExactlyOnceWith(queue, {
      limit: 1,
      modules: ["PIPELINE"],
    });
  });

  it("does not know another account's agent", async () => {
    const { works, queue, sut } = setup();
    await expect(
      sut.execute({ ...queue, accountId: "other", limit: 1 }),
    ).rejects.toMatchObject({ code: ErrorCodes.AGENT_NOT_FOUND });
    expect(works.list).not.toHaveBeenCalled();
  });
});
