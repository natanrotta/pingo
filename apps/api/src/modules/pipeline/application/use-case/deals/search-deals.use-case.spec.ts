import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { SearchDealsUseCase } from "./search-deals.use-case";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-08T12:00:00Z");

describe("SearchDealsUseCase", () => {
  const setup = async () => {
    const world = await boardWorld();
    const { deals, stages, pipelineId, base } = world;
    const saved = await stages.save("a", pipelineId, [
      { name: "Proposta", color: "blue" },
    ]);
    const proposal = saved!.find((stage) => stage.kind === "CUSTOM")!;
    deals.addContact({ id: "c2", name: "Bia" });
    const make = async (
      contactId: string,
      stageId: string,
      daysAgo: number,
    ) => {
      const deal = (await deals.create("a", {
        pipelineId,
        stageId,
        contactId,
        tagIds: [],
      }))!;
      deals.rows.set(deal.id, {
        ...deals.rows.get(deal.id)!,
        stageEnteredAt: new Date(NOW.getTime() - daysAgo * DAY),
      });
      return deal.id;
    };
    const anaBase = await make("c1", base.id, 10);
    const biaBase = await make("c2", base.id, 1);
    const anaProposal = await make("c1", proposal.id, 5);
    const sut = new SearchDealsUseCase(stages, deals);
    const search = (input: Record<string, unknown> = {}) =>
      sut.execute(
        {
          accountId: "a",
          pipelineId,
          sort: "longestInStage",
          limit: 30,
          ...input,
        },
        NOW,
      );
    const idsOf = async (input: Record<string, unknown> = {}) =>
      (await search(input)).deals.map(({ id }) => id);
    return { ...world, proposal, anaBase, biaBase, anaProposal, search, idsOf };
  };

  it("lists the whole pipeline, the longest in its stage first", async () => {
    const { idsOf, anaBase, biaBase, anaProposal, base } = await setup();
    expect(await idsOf()).toEqual([anaBase, anaProposal, biaBase]);
    expect(await idsOf({ sort: "shortestInStage" })).toEqual([
      biaBase,
      anaProposal,
      anaBase,
    ]);
    expect(await idsOf({ stageId: base.id })).toEqual([anaBase, biaBase]);
    expect((await idsOf({ sort: "manual" })).sort()).toEqual(
      [anaBase, biaBase, anaProposal].sort(),
    );
  });

  it("pages the whole pipeline with the cursor it hands out", async () => {
    const { search, anaBase, biaBase, anaProposal } = await setup();
    const first = await search({ limit: 2 });
    expect(first.deals.map(({ id }) => id)).toEqual([anaBase, anaProposal]);
    const second = await search({ limit: 2, cursor: first.nextCursor! });
    expect(second.deals.map(({ id }) => id)).toEqual([biaBase]);
    expect(second.nextCursor).toBeNull();
  });

  it("filters by contact, by the days stopped and by the board's filters", async () => {
    const { idsOf, deals, anaBase, biaBase, anaProposal } = await setup();
    expect(await idsOf({ contactId: "c1" })).toEqual([anaBase, anaProposal]);
    expect(await idsOf({ contactId: "nobody" })).toEqual([]);
    expect(await idsOf({ stoppedDays: 5 })).toEqual([anaBase, anaProposal]);
    expect(await idsOf({ stoppedDays: 6 })).toEqual([anaBase]);
    expect(await idsOf({ stoppedDays: 0 })).toHaveLength(3);
    expect(await idsOf({ stoppedDays: 2, contactId: "c2" })).toEqual([]);
    expect(await idsOf({ search: "bia" })).toEqual([biaBase]);
    expect(await idsOf({ search: "  " })).toHaveLength(3);

    await deals.changeStatus(
      "a",
      anaBase,
      { status: "WON", lostReason: null },
      new Date(NOW.getTime() - 3 * DAY),
    );
    expect(await idsOf({ statuses: ["WON"] })).toEqual([anaBase]);
    expect(await idsOf({ statuses: ["OPEN"], stoppedDays: 5 })).toEqual([
      anaProposal,
    ]);
    expect(await idsOf({ assignee: "user" })).toEqual([]);
  });

  it("refuses a pipeline or a stage that is not the account's, and a made-up cursor", async () => {
    const { search, proposal } = await setup();
    await expect(search({ accountId: "b" })).rejects.toMatchObject({
      code: ErrorCodes.PIPELINE_NOT_FOUND,
    });
    await expect(search({ stageId: "nope" })).rejects.toMatchObject({
      code: ErrorCodes.PIPELINE_STAGE_NOT_FOUND,
    });
    await expect(
      search({ stageId: proposal.id, cursor: "p.a0.x" }),
    ).rejects.toMatchObject({ code: ErrorCodes.BAD_REQUEST });
  });
});
