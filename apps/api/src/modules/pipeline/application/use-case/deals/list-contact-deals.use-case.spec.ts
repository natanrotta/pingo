import { ContactDealsQuery } from "@modules/pipeline/application/dto/deal.dto";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ListContactDealsUseCase } from "./list-contact-deals.use-case";

describe("ListContactDealsUseCase", () => {
  const setup = async () => {
    const world = await boardWorld();
    const { deals, pipelines, groups, pipelineId, base } = world;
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
    const sut = new ListContactDealsUseCase(deals);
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
        valueCents: null,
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
        valueCents: null,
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

  it.each([0, 1, 20, 21, 50, 51])(
    "pages through %i tied deals using wire cursors",
    async (count) => {
      const { sut, deals, first, pipelineId } = await setup();
      const row = deals.rows.get(first.id)!;
      deals.rows.clear();
      const expected = Array.from({ length: count }, () => crypto.randomUUID())
        .sort()
        .reverse();
      for (const id of expected) deals.rows.set(id, { ...row, id });
      const ids: string[] = [];
      const input = { accountId: "a", contactId: "c1" };
      let before: { at: Date; id: string; scope: string } | undefined;
      for (let offset = 0; offset < Math.max(count, 1); offset += 20) {
        const page = await sut.page({ ...input, ...(before && { before }) });
        expect(page.deals).toHaveLength(Math.min(20, count - offset));
        for (const deal of page.deals) {
          expect(deal.pipelineId).toBe(pipelineId);
          ids.push(deal.id);
        }
        expect(Boolean(page.nextCursor)).toBe(offset + 20 < count);
        if (page.nextCursor)
          before = ContactDealsQuery.parse({
            paged: "1",
            cursor: page.nextCursor,
          }).cursor;
      }
      expect(ids).toEqual(expected);
      expect((await sut.execute(input)).map((deal) => deal.id)).toEqual(
        expected.slice(0, 20),
      );
    },
  );

  it("puts the deal asked for first, however old, then the open ones", async () => {
    const { sut, deals, first } = await setup();
    const row = deals.rows.get(first.id)!;
    deals.rows.clear();
    // The newest first: 000 is the oldest of them.
    const ids = Array.from(
      { length: 120 },
      (_, index) => `deal-${String(index).padStart(3, "0")}`,
    );
    for (const id of ids) deals.rows.set(id, { ...row, id, status: "LOST" });
    deals.rows.set("deal-100", { ...row, id: "deal-100", status: "OPEN" });
    const around = async (dealId?: string, contactId = "c1") =>
      (await sut.around({ accountId: "a", contactId }, dealId, 3)).map(
        ({ id }) => id,
      );
    expect(await around("deal-000")).toEqual([
      "deal-000",
      "deal-100",
      "deal-119",
    ]);
    expect(await around()).toEqual(["deal-100", "deal-119", "deal-118"]);
    expect(await around("gone")).toEqual(["deal-100", "deal-119", "deal-118"]);
    expect(await around(undefined, "nobody")).toEqual([]);
  });

  it("rejects a cursor from another contact", async () => {
    const { sut } = await setup();
    const first = await sut.page({ accountId: "a", contactId: "c1", limit: 1 });
    const before = ContactDealsQuery.parse({
      cursor: first.nextCursor,
    }).cursor!;
    await expect(
      sut.page({ accountId: "a", contactId: "c2", before }),
    ).rejects.toMatchObject({ statusCode: 400 });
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
