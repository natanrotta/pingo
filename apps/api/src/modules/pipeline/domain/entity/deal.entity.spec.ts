import { ErrorCodes } from "@shared/error/error-codes";
import { Deal } from "./deal.entity";
import {
  makeDeal,
  makePipelineStage,
} from "@modules/pipeline/test/pipeline.factory";

const ENTERED = new Date("2026-01-01T12:00:00Z");
const NOW = new Date("2026-02-01T12:00:00Z");
const base = makePipelineStage({ id: "base", kind: "ENTRY", position: 0 });
const qualifying = makePipelineStage({ id: "stage-1" });
const proposal = makePipelineStage({ id: "stage-2", position: 2 });
const done = makePipelineStage({ id: "done", kind: "EXIT", position: 3 });
const mismatch = expect.objectContaining({
  code: ErrorCodes.DEAL_STATUS_STAGE_MISMATCH,
});

describe("Deal", () => {
  describe("moveTo", () => {
    it("restarts the time in the stage only when the stage changes", () => {
      const deal = makeDeal({ stageEnteredAt: ENTERED });
      const reordered = deal.moveTo(qualifying, "a5", NOW);
      expect(reordered.position).toBe("a5");
      expect(reordered.stageEnteredAt).toEqual(ENTERED);

      const moved = deal.moveTo(proposal, "a0", NOW);
      expect(moved.stageId).toBe("stage-2");
      expect(moved.stageEnteredAt).toEqual(NOW);
      expect(deal.stageId).toBe("stage-1");
    });

    it("never takes an open deal into Concluído", () => {
      expect(() => makeDeal().moveTo(done, "a0", NOW)).toThrow(mismatch);
    });

    it("reorders a closed deal inside Concluído without opening it", () => {
      const deal = makeDeal().close("WON", done, "a0", null, NOW);
      const later = new Date("2026-03-01T12:00:00Z");
      const reordered = deal.moveTo(done, "a1", later);
      expect(reordered.status).toBe("WON");
      expect(reordered.reopenStageId).toBe("stage-1");
      expect(reordered.position).toBe("a1");
      expect(reordered.stageEnteredAt).toEqual(NOW);
    });

    it("opens a closed deal taken out of Concluído", () => {
      const deal = makeDeal().close("LOST", done, "a0", "Sem interesse", NOW);
      const moved = deal.moveTo(proposal, "a0", NOW);
      expect(moved.state).toEqual({
        stageId: "stage-2",
        status: "OPEN",
        position: "a0",
        stageEnteredAt: NOW,
        reopenStageId: null,
        lostReason: null,
        closedAt: null,
      });
    });
  });

  it("never starts in Concluído, nor moves to another pipeline's stage", () => {
    expect(() => Deal.assertOpensIn(done)).toThrow(mismatch);
    expect(() => Deal.assertOpensIn(base)).not.toThrow();
    const foreign = makePipelineStage({ id: "x", pipelineId: "pipeline-2" });
    expect(() => makeDeal().moveTo(foreign, "a0", NOW)).toThrow(
      /another pipeline/,
    );
  });

  describe("close", () => {
    it("goes to Concluído and remembers the stage it closed from", () => {
      const deal = makeDeal({ stageEnteredAt: ENTERED }).close(
        "WON",
        done,
        "a0",
        "ignored when won",
        NOW,
      );
      expect(deal.state).toEqual({
        stageId: "done",
        status: "WON",
        position: "a0",
        stageEnteredAt: NOW,
        reopenStageId: "stage-1",
        lostReason: null,
        closedAt: NOW,
      });
    });

    it("keeps a trimmed reason on a lost deal, none when blank", () => {
      expect(
        makeDeal().close("LOST", done, "a0", "  Já é cliente ", NOW).lostReason,
      ).toBe("Já é cliente");
      expect(
        makeDeal().close("LOST", done, "a0", "   ", NOW).lostReason,
      ).toBeNull();
    });

    it("changes between won and lost in place", () => {
      const won = makeDeal().close("WON", done, "a0", null, NOW);
      const later = new Date("2026-03-01T12:00:00Z");
      const lost = won.close("LOST", done, "zz", "Preço", later);
      expect(lost.state).toEqual({
        ...won.state,
        status: "LOST",
        lostReason: "Preço",
        closedAt: later,
      });
    });

    it("only closes into Concluído", () => {
      expect(() => makeDeal().close("WON", proposal, "a0", null, NOW)).toThrow(
        mismatch,
      );
    });
  });

  describe("reopen", () => {
    it("opens in the stage given and clears what closing set", () => {
      const closed = makeDeal().close("LOST", done, "a0", "Preço", NOW);
      const reopened = closed.reopen(qualifying, "Zz", NOW);
      expect(reopened.isOpen).toBe(true);
      expect(reopened.stageId).toBe("stage-1");
      expect(reopened.reopenStageId).toBeNull();
      expect(reopened.lostReason).toBeNull();
      expect(reopened.closedAt).toBeNull();
    });

    it("reopens where it closed from, or in Base once that stage is gone", () => {
      const closed = makeDeal().close("LOST", done, "a0", null, NOW);
      const stages = [base, qualifying, proposal, done];
      expect(closed.reopenStage(stages)).toBe(qualifying);
      expect(closed.reopenStage([base, proposal, done])).toBe(base);
      const forgotten = makeDeal({
        status: "WON",
        stageId: "done",
        closedAt: NOW,
      });
      expect(forgotten.reopenStage(stages)).toBe(base);
    });

    it("only reopens a won or lost deal", () => {
      expect(() => makeDeal().reopen(proposal, "a0", NOW)).toThrow(mismatch);
    });

    it("never reopens into Concluído", () => {
      const closed = makeDeal().close("WON", done, "a0", null, NOW);
      expect(() => closed.reopen(done, "a0", NOW)).toThrow(mismatch);
      expect(closed.reopen(base, "a0", NOW).stageId).toBe("base");
    });
  });

  describe("a change of status", () => {
    const stages = [base, qualifying, proposal, done];

    it("closes into Concluído and reopens where it was", () => {
      const deal = makeDeal({ stageEnteredAt: ENTERED });
      expect(deal.statusTarget("LOST", stages)).toBe(done);
      const lost = deal.withStatus("LOST", "  Preço  ", stages, "Zz", NOW);
      expect(lost.state).toMatchObject({
        stageId: "done",
        position: "Zz",
        status: "LOST",
        lostReason: "Preço",
        reopenStageId: "stage-1",
        closedAt: NOW,
      });

      expect(lost.statusTarget("OPEN", stages)).toBe(qualifying);
      const later = new Date("2026-03-01T12:00:00Z");
      const open = lost.withStatus("OPEN", "ignored", stages, "Zy", later);
      expect(open.state).toMatchObject({
        stageId: "stage-1",
        position: "Zy",
        status: "OPEN",
        lostReason: null,
        closedAt: null,
        stageEnteredAt: later,
      });
    });

    it("keeps the date it closed and its reason when sent the same status again", () => {
      const lost = makeDeal().withStatus("LOST", "Preço", stages, "Zz", NOW);
      const later = new Date("2026-03-01T12:00:00Z");
      expect(
        lost.withStatus("LOST", null, stages, "Zy", later).state,
      ).toMatchObject({
        status: "LOST",
        lostReason: "Preço",
        closedAt: NOW,
        position: "Zz",
      });
      expect(
        lost.withStatus("LOST", "Prazo", stages, "Zy", later).state,
      ).toMatchObject({
        lostReason: "Prazo",
        closedAt: NOW,
      });
    });

    it("stays where it is for the same status, or won to lost", () => {
      const deal = makeDeal();
      expect(deal.statusTarget("OPEN", stages)).toBeNull();
      expect(deal.withStatus("OPEN", null, stages, "x", NOW)).toBe(deal);

      const won = deal.withStatus("WON", "no reason kept", stages, "a0", NOW);
      expect(won.lostReason).toBeNull();
      expect(won.statusTarget("LOST", stages)).toBeNull();
      const lost = won.withStatus("LOST", "", stages, "ignored", NOW);
      expect(lost.state).toMatchObject({
        stageId: "done",
        position: "a0",
        status: "LOST",
        lostReason: null,
      });
    });

    it("reopens in Base once its stage is gone", () => {
      const lost = makeDeal().withStatus("LOST", null, stages, "a0", NOW);
      expect(lost.statusTarget("OPEN", [base, done])).toBe(base);
    });
  });

  it("puts dates as ISO strings on the wire", () => {
    const json = makeDeal({ tagIds: ["tag-1"] })
      .close("LOST", done, "a0", "Preço", NOW)
      .toJSON();
    expect(json).toMatchObject({
      status: "LOST",
      stageId: "done",
      stageEnteredAt: NOW.toISOString(),
      closedAt: NOW.toISOString(),
      lostReason: "Preço",
      tagIds: ["tag-1"],
    });
  });

  it("says who it is with, and keeps the assignee through a move", () => {
    const agent = { type: "agent" as const, id: "ag-1", name: "SDR", color: 3 };
    expect(makeDeal().toJSON().assignee).toBeNull();
    const deal = makeDeal({ assignee: agent });
    expect(deal.assignee).toEqual(agent);
    expect(deal.moveTo(proposal, "a0", NOW).toJSON().assignee).toEqual(agent);
  });
});
