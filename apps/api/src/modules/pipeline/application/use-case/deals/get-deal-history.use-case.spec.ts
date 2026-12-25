import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import type { AccountEventFact } from "@modules/activity/domain/entity/account-event.entity";
import {
  HISTORY_DEFAULT_LIMIT,
  HISTORY_MAX_LIMIT,
} from "@modules/activity/domain/value-object/history-limit";
import { InMemoryAccountEventsRepository } from "@modules/activity/test/in-memory-account-events.repository";
import { InMemoryDealNotesRepository } from "@modules/pipeline/test/in-memory-deal-notes.repository";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { GetDealHistoryUseCase } from "./get-deal-history.use-case";

const setup = async () => {
  const world = await boardWorld();
  const deal = (await world.deals.create("a", {
    pipelineId: world.pipelineId,
    stageId: world.base.id,
    contactId: "c1",
    tagIds: [],
  }))!;
  const events = new InMemoryAccountEventsRepository();
  const notes = new InMemoryDealNotesRepository();
  let minute = 0;
  const seed = (
    fact: AccountEventFact,
    origin: Parameters<typeof events.seed>[0]["origin"],
    dealId = deal.id,
  ) =>
    events.seed({
      id: `e-${minute}`,
      accountId: "a",
      dealId,
      contactId: "c1",
      ...fact,
      origin,
      occurredAt: new Date(Date.UTC(2026, 11, 8, 10, minute++)),
    });
  return {
    ...world,
    deal,
    events,
    notes,
    seed,
    sut: new GetDealHistoryUseCase(world.deals, events, notes),
  };
};

describe("GetDealHistoryUseCase", () => {
  it("lists what happened to the deal, the newest first, each with who did it", async () => {
    const { sut, deal, events, seed } = await setup();
    const ana = { type: "user" as const, id: "u-1", name: "Ana" };
    const sdr = { type: "agent" as const, id: "ag-1", name: "SDR", color: 3 };
    events.authors.set("u-1", ana).set("ag-1", sdr);
    seed(
      {
        type: "deal.created",
        payload: {
          pipelineId: "p",
          pipelineName: "Inbound",
          stageId: "s",
          stageName: "Base",
        },
      },
      { actor: { type: "user", userId: "u-1" }, source: "dashboard" },
    );
    seed(
      {
        type: "chat.started",
        payload: { by: "contact", channel: "WHATSAPP", chatId: "chat-1" },
      },
      { actor: null, source: "system" },
    );
    seed(
      { type: "deal.won", payload: {} },
      { actor: { type: "agent", agentId: "ag-1" }, source: "mcp" },
    );
    seed({ type: "deal.won", payload: {} }, SYSTEM_ORIGIN, "another-deal");

    const { events: lines } = await sut.execute({
      accountId: "a",
      dealId: deal.id,
    });

    expect(lines).toEqual([
      expect.objectContaining({
        type: "deal.won",
        actor: sdr,
        source: "mcp",
        payload: {},
      }),
      {
        id: "e-1",
        type: "chat.started",
        actor: null,
        source: "system",
        aiActionId: null,
        pipelineName: null,
        payload: { by: "contact", channel: "WHATSAPP", chatId: "chat-1" },
        occurredAt: "2026-12-08T10:01:00.000Z",
      },
      expect.objectContaining({ type: "deal.created", actor: ana }),
    ]);
  });

  it("brings the text of the notes its lines tell of, and of no other", async () => {
    const { sut, deal, notes, seed } = await setup();
    const write = (text: string) =>
      notes.create("a", { dealId: deal.id, author: null, text });
    const told = await write("Quer desconto");
    await write("Mais antiga que as linhas lidas");
    seed(
      { type: "deal.note_added", payload: { noteId: told.id } },
      SYSTEM_ORIGIN,
    );
    const history = await sut.execute({ accountId: "a", dealId: deal.id });
    expect(history.notes).toEqual({ [told.id]: "Quer desconto" });
    expect(history.events[0]).toMatchObject({ payload: { noteId: told.id } });
  });

  it("reads 100 lines unless told, and never more than 200", async () => {
    const { sut, deal, events } = await setup();
    const list = vi.spyOn(events, "listByDeal");
    const read = (limit?: number) =>
      sut.execute({ accountId: "a", dealId: deal.id, limit });
    await read();
    expect(list).toHaveBeenLastCalledWith("a", deal.id, HISTORY_DEFAULT_LIMIT);
    await read(5);
    expect(list).toHaveBeenLastCalledWith("a", deal.id, 5);
    await read(10_000);
    expect(list).toHaveBeenLastCalledWith("a", deal.id, HISTORY_MAX_LIMIT);
    await read(0);
    expect(list).toHaveBeenLastCalledWith("a", deal.id, 1);
  });

  it("is 404 for another account's deal, reading nothing", async () => {
    const { sut, deal, events } = await setup();
    const list = vi.spyOn(events, "listByDeal");
    await expect(
      sut.execute({ accountId: "b", dealId: deal.id }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
    expect(list).not.toHaveBeenCalled();
  });
});
