import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ListContactDealsUseCase } from "./list-contact-deals.use-case";

describe("ListContactDealsUseCase", () => {
  const setup = async () => {
    const world = await boardWorld();
    const { deals, pipelines, stages, groups, pipelineId, base } = world;
    const group = await groups.ensureDefault("a");
    const other = await pipelines.create("a", {
      groupId: group.id,
      name: "Outbound",
    });
    deals.addContact({ id: "c2", name: "Bia" });
    const make = (pipeline: string, stageId: string, contactId = "c1") =>
      deals.create("a", {
        pipelineId: pipeline,
        stageId,
        contactId,
        tagIds: [],
      });
    const first = (await make(pipelineId, base.id))!;
    const second = (await make(other.pipeline.id, other.stages[0]!.id))!;
    await make(pipelineId, base.id, "c2");
    // The in-memory rows are made now, in the same instant: this one is newer.
    deals.rows.set(second.id, {
      ...deals.rows.get(second.id)!,
      createdAt: new Date("2099-06-01T12:00:00Z"),
    });
    const sut = new ListContactDealsUseCase(deals, pipelines, stages, groups);
    return { ...world, sut, first, second, other, group };
  };

  it("lists the contact's deals of every pipeline, the newest first, with the names", async () => {
    const { sut, deals, first, second, pipelineId, base, other, group } =
      await setup();
    deals.users.set("u-1", {
      accountId: "a",
      name: "Ana",
      avatarRef: "user-12",
    });
    await deals.assign("a", first.id, { type: "user", userId: "u-1" });

    expect(await sut.execute({ accountId: "a", contactId: "c1" })).toEqual([
      {
        id: second.id,
        groupName: group.name,
        pipelineId: other.pipeline.id,
        pipelineName: "Outbound",
        stageId: other.stages[0]!.id,
        stageName: other.stages[0]!.name,
        stageColor: other.stages[0]!.color,
        status: "OPEN",
        stageEnteredAt: expect.any(String),
        assignee: null,
        createdAt: "2099-06-01T12:00:00.000Z",
      },
      {
        id: first.id,
        groupName: group.name,
        pipelineId,
        pipelineName: "Inbound",
        stageId: base.id,
        stageName: base.name,
        stageColor: base.color,
        status: "OPEN",
        stageEnteredAt: expect.any(String),
        assignee: {
          type: "user",
          id: "u-1",
          name: "Ana",
          avatarRef: "user-12",
        },
        createdAt: expect.any(String),
      },
    ]);
  });

  it("is bounded, and scoped to the account", async () => {
    const { sut } = await setup();
    expect(
      await sut.execute({ accountId: "a", contactId: "c1", limit: 1 }),
    ).toHaveLength(1);
    expect(
      await sut.execute({ accountId: "a", contactId: "c1", limit: 0 }),
    ).toHaveLength(1);
    expect(await sut.execute({ accountId: "b", contactId: "c1" })).toEqual([]);
    expect(await sut.execute({ accountId: "a", contactId: "nobody" })).toEqual(
      [],
    );
  });
});
