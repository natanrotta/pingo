import type { DealEventType } from "@pingo/shared-types";
import { crmEventPayload } from "@modules/pipeline/domain/entity/crm-event.entity";
import { InMemoryCrmEventsRepository } from "@modules/pipeline/test/in-memory-crm-events.repository";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import {
  DEAL_HISTORY_DEFAULT_LIMIT,
  DEAL_HISTORY_MAX_LIMIT,
  GetDealHistoryUseCase,
} from "./get-deal-history.use-case";

const setup = async () => {
  const world = await boardWorld();
  const deal = (await world.deals.create("a", {
    pipelineId: world.pipelineId,
    stageId: world.base.id,
    contactId: "c1",
    tagIds: [],
  }))!;
  const events = new InMemoryCrmEventsRepository();
  let minute = 0;
  const seed = (
    type: DealEventType,
    payload: unknown,
    origin: Parameters<typeof events.seed>[0]["origin"],
    dealId = deal.id,
  ) =>
    events.seed({
      id: `e-${minute}`,
      accountId: "a",
      dealId,
      contactId: "c1",
      type,
      origin,
      aiActionId: null,
      payload: crmEventPayload(type, payload),
      occurredAt: new Date(Date.UTC(2026, 11, 8, 10, minute++)),
    });
  return {
    ...world,
    deal,
    events,
    seed,
    sut: new GetDealHistoryUseCase(world.deals, events),
  };
};

describe("GetDealHistoryUseCase", () => {
  it("lists what happened to the deal, the newest first, each with who did it", async () => {
    const { sut, deal, events, seed } = await setup();
    const ana = { type: "user" as const, id: "u-1", name: "Ana" };
    const sdr = { type: "agent" as const, id: "ag-1", name: "SDR", color: 3 };
    events.authors.set("u-1", ana).set("ag-1", sdr);
    seed(
      "deal_created",
      {
        pipelineId: "p",
        pipelineName: "Inbound",
        stageId: "s",
        stageName: "Base",
      },
      { actor: { type: "user", userId: "u-1" }, source: "dashboard" },
    );
    seed(
      "chat_started",
      { by: "contact", channel: "WHATSAPP", chat_id: "chat-1" },
      { actor: null, source: "system" },
    );
    seed(
      "won",
      {},
      { actor: { type: "agent", agentId: "ag-1" }, source: "mcp" },
    );
    seed("won", {}, { actor: null, source: "system" }, "another-deal");

    const { events: lines } = await sut.execute({
      accountId: "a",
      dealId: deal.id,
    });

    expect(lines).toEqual([
      expect.objectContaining({
        type: "won",
        actor: sdr,
        source: "mcp",
        payload: {},
      }),
      {
        id: "e-1",
        type: "chat_started",
        actor: null,
        source: "system",
        aiActionId: null,
        payload: { by: "contact", channel: "WHATSAPP", chatId: "chat-1" },
        occurredAt: "2026-12-08T10:01:00.000Z",
      },
      expect.objectContaining({ type: "deal_created", actor: ana }),
    ]);
  });

  it("reads 100 lines unless told, and never more than 200", async () => {
    const { sut, deal, events } = await setup();
    const list = vi.spyOn(events, "listByDeal");
    const read = (limit?: number) =>
      sut.execute({ accountId: "a", dealId: deal.id, limit });
    await read();
    expect(list).toHaveBeenLastCalledWith(
      "a",
      deal.id,
      DEAL_HISTORY_DEFAULT_LIMIT,
    );
    await read(5);
    expect(list).toHaveBeenLastCalledWith("a", deal.id, 5);
    await read(10_000);
    expect(list).toHaveBeenLastCalledWith("a", deal.id, DEAL_HISTORY_MAX_LIMIT);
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
