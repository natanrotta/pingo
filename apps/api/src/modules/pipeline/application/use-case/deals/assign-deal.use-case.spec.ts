import { noHandoffs } from "@modules/ai-actions/test/no-handoffs";
import {
  agentOrigin,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import { fakeDealHistory } from "@modules/pipeline/test/fake-deal-history";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { AssignDealUseCase } from "./assign-deal.use-case";

const setup = async () => {
  const world = await boardWorld();
  const { deals, pipelineId, base } = world;
  const agents = new InMemoryAgentsRepository();
  const seedAgent = (name: string, overrides = {}) => {
    const agent = agents.seed({ accountId: "a", name, color: 2, ...overrides });
    deals.agents.set(agent.id, { accountId: "a", name, color: 2 });
    return agent;
  };
  const sdr = seedAgent("SDR");
  const closer = seedAgent("Closer");
  deals.users.set("u-1", {
    accountId: "a",
    name: "Ana",
    avatarRef: "user-12",
  });
  deals.users.set("u-9", { accountId: "b", name: "Outra" });
  const deal = (await deals.create("a", {
    pipelineId,
    stageId: base.id,
    contactId: "c1",
    tagIds: [],
  }))!;
  const recorder = fakeDealHistory();
  const handoffs = noHandoffs();
  const sut = new AssignDealUseCase(deals, agents, recorder.history, handoffs);
  const assign = (
    assignee: Parameters<typeof sut.execute>[0]["assignee"],
    origin = userOrigin("u-1"),
    accountId = "a",
  ) => sut.execute({ accountId, dealId: deal.id, assignee, origin });
  return {
    ...world,
    agents,
    seedAgent,
    sdr,
    closer,
    deal,
    recorder,
    assign,
    handoffs,
  };
};

/** As the history keeps the user: the name of the moment, no illustration. */
const ana = { type: "user", id: "u-1", name: "Ana" };
/** As a read of the deal shows the user. */
const anaNow = { ...ana, avatarRef: "user-12" };

describe("AssignDealUseCase", () => {
  it("the user takes a deal for itself: assigned, from nobody", async () => {
    const { assign, deals, deal, recorder } = await setup();
    expect(await assign({ type: "user", userId: "u-1" })).toEqual(anaNow);
    expect((await deals.findById("a", deal.id))?.assignee).toEqual(anaNow);
    expect(recorder.events).toEqual([
      expect.objectContaining({
        accountId: "a",
        dealId: deal.id,
        contactId: "c1",
        pipelineId: deal.pipelineId,
        assignee: { type: "user", userId: "u-1" },
        type: "deal.assigned",
        origin: userOrigin("u-1"),
        payload: { to: ana, from: null, taken: true },
      }),
    ]);
  });

  it("closes the open handoffs of the deal when the user takes it, and only then", async () => {
    const { assign, sdr, deal, handoffs } = await setup();
    await assign({ type: "agent", agentId: sdr.id });
    expect(handoffs.execute).not.toHaveBeenCalled();
    await assign({ type: "user", userId: "u-1" });
    expect(handoffs.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: "a",
        target: { dealId: deal.id },
        userId: "u-1",
      }),
    );
  });

  it("the user hands it to an agent, and then to nobody: passed on, with the names of the moment", async () => {
    const { assign, sdr, recorder } = await setup();
    const agent = { type: "agent", id: sdr.id, name: "SDR", color: 2 };
    await assign({ type: "user", userId: "u-1" });
    expect(await assign({ type: "agent", agentId: sdr.id })).toEqual(agent);
    expect(await assign(null)).toBeNull();
    expect(recorder.events.map(({ type, payload }) => [type, payload])).toEqual(
      [
        ["deal.assigned", { to: ana, from: null, taken: true }],
        ["deal.assigned", { to: agent, from: ana, taken: false }],
        ["deal.assigned", { to: null, from: agent, taken: false }],
      ],
    );
  });

  it("an agent that takes it for itself is assigned; one that gives it to another passes it on", async () => {
    const { assign, sdr, closer, recorder } = await setup();
    await assign({ type: "agent", agentId: sdr.id }, agentOrigin(sdr.id));
    await assign({ type: "agent", agentId: closer.id }, agentOrigin(sdr.id));
    expect(recorder.events).toEqual([
      expect.objectContaining({
        type: "deal.assigned",
        origin: agentOrigin(sdr.id),
        payload: expect.objectContaining({ taken: true }),
      }),
      expect.objectContaining({
        type: "deal.assigned",
        origin: agentOrigin(sdr.id),
        payload: expect.objectContaining({ taken: false }),
      }),
    ]);
  });

  it("writes nothing and records nothing when it is already with the target", async () => {
    const { assign, deals, sdr, recorder } = await setup();
    expect(await assign(null)).toBeNull();
    await assign({ type: "agent", agentId: sdr.id });
    const write = vi.spyOn(deals, "assign");
    expect(await assign({ type: "agent", agentId: sdr.id })).toMatchObject({
      id: sdr.id,
    });
    expect(write).not.toHaveBeenCalled();
    expect(recorder.events).toHaveLength(1);
  });

  it("refuses an agent that does not exist, was deleted, is of another account or is turned off", async () => {
    const { assign, agents, seedAgent, sdr, deals, deal, recorder } =
      await setup();
    const off = seedAgent("Off", { active: false });
    const foreign = agents.seed({ accountId: "b" });
    await agents.softDelete("a", sdr.id);
    for (const agentId of [
      "00000000-0000-4000-8000-000000000000",
      sdr.id,
      foreign.id,
    ]) {
      await expect(assign({ type: "agent", agentId })).rejects.toMatchObject({
        code: ErrorCodes.AGENT_NOT_FOUND,
      });
    }
    await expect(
      assign({ type: "agent", agentId: off.id }),
    ).rejects.toMatchObject({ code: ErrorCodes.AGENT_INACTIVE });
    expect((await deals.findById("a", deal.id))?.assignee).toBeNull();
    expect(recorder.events).toEqual([]);
  });

  it("refuses a user that is not of the account", async () => {
    const { assign, recorder } = await setup();
    for (const userId of ["u-9", "nobody"]) {
      await expect(assign({ type: "user", userId })).rejects.toMatchObject({
        code: ErrorCodes.USER_NOT_FOUND,
        statusCode: 404,
      });
    }
    expect(recorder.events).toEqual([]);
  });

  it("is 404 for another account's deal", async () => {
    const { assign, recorder } = await setup();
    await expect(
      assign({ type: "user", userId: "u-9" }, userOrigin("u-9"), "b"),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
    expect(recorder.events).toEqual([]);
  });
});
