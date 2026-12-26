import { describe, expect, it } from "vitest";
import { makeAiAction } from "@/test/factories";
import {
  chatPathOf,
  contextOf,
  dealPathOf,
  decisionOf,
  firstName,
  handedOver,
  relativeTime,
  STATUS_TONES,
  timeLeft,
  timelineStep,
} from "./aiActionDisplay";

const event = (
  type: Parameters<typeof timelineStep>[0]["type"],
  detail: Record<string, unknown> | null = null,
  by: { id: string; name: string } | null = null,
) => ({ id: "ev", type, detail, by, createdAt: "2026-12-08T12:00:00.000Z" });

describe("STATUS_TONES", () => {
  it("tints each status: violet waits, blue is a handoff, green went, red did not", () => {
    expect(STATUS_TONES).toEqual({
      executed: "neutral",
      pending: "warning",
      handoff_open: "info",
      approved: "info",
      executing: "info",
      unconfirmed: "warning",
      refused: "error",
      expired: "neutral",
      cancelled: "neutral",
      failed: "error",
      blocked: "neutral",
      handoff_assumed: "success",
      handoff_closed: "neutral",
    });
  });
});

describe("decisionOf", () => {
  it("names who decided, by the first name, and where", () => {
    const decidedBy = { id: "u1", name: "Ana Souza Lima" };
    expect(
      decisionOf(
        makeAiAction({
          status: "approved",
          decidedBy,
          decidedVia: "dashboard",
        }),
      ),
    ).toEqual({ key: "decision.by.dashboard", params: { name: "Ana" } });
    expect(
      decisionOf(
        makeAiAction({ status: "refused", decidedBy, decidedVia: "whatsapp" }),
      ),
    ).toEqual({ key: "decision.by.whatsapp", params: { name: "Ana" } });
  });

  it("says why nobody decided: the policy, a direct run or a request still open", () => {
    expect(decisionOf(makeAiAction({ status: "blocked" })).key).toBe(
      "decision.policy",
    );
    expect(
      decisionOf(makeAiAction({ status: "executed", mode: "direct" })).key,
    ).toBe("decision.direct");
    // Approved by someone who is no longer in the account: never "Direto".
    expect(decisionOf(makeAiAction({ status: "executed" })).key).toBe(
      "decision.none",
    );
    expect(decisionOf(makeAiAction({ status: "expired" })).key).toBe(
      "decision.expired",
    );
    expect(decisionOf(makeAiAction({ status: "pending" })).key).toBe(
      "decision.waiting",
    );
    expect(decisionOf(makeAiAction({ status: "handoff_open" })).key).toBe(
      "decision.waiting",
    );
    expect(decisionOf(makeAiAction({ status: "failed" })).key).toBe(
      "decision.none",
    );
  });
});

describe("contextOf", () => {
  it("is the target's label for a deal and for what has no phrase of its own", () => {
    expect(
      contextOf(
        makeAiAction({ target: { type: "deal", label: "Inbound › Proposta" } }),
      ),
    ).toBe("Inbound › Proposta");
    expect(
      contextOf(
        makeAiAction({ target: { type: "contact", label: "240 contatos" } }),
      ),
    ).toBe("240 contatos");
  });

  it("names the kind for a chat, a campaign and a template", () => {
    const of = (type: "chat" | "campaign" | "template") =>
      contextOf(makeAiAction({ target: { type, label: "x" } }));
    expect(of("chat")).toEqual({ key: "context.chat" });
    expect(of("campaign")).toEqual({ key: "context.campaign" });
    expect(of("template")).toEqual({ key: "context.template" });
  });

  it("falls back to the summary without a target", () => {
    expect(contextOf(makeAiAction({ target: null, summary: "Resumo" }))).toBe(
      "Resumo",
    );
    expect(contextOf(makeAiAction({ target: null, summary: null }))).toBe("");
  });
});

describe("links and what a refusal hands over", () => {
  it("opens the chat in the inbox", () => {
    expect(chatPathOf({ chatId: "c 1" })).toBe("/inbox?chat=c+1");
    expect(chatPathOf({ chatId: null })).toBeNull();
  });

  it("opens the board of the deal's origin, and nothing without it", () => {
    expect(dealPathOf({ dealId: "d1", pipelineId: "p1" })).toBe("/pipeline/p1");
    expect(dealPathOf({ dealId: "d1", pipelineId: null })).toBeNull();
    expect(dealPathOf({ dealId: null, pipelineId: "p1" })).toBeNull();
  });

  it("hands over the deal before the chat", () => {
    expect(handedOver({ chatId: "c1", dealId: "d1" })).toBe("deal");
    expect(handedOver({ chatId: "c1", dealId: null })).toBe("chat");
    expect(handedOver({ chatId: null, dealId: null })).toBeNull();
  });
});

describe("firstName", () => {
  it("is the first word", () => {
    expect(firstName("  Ana Souza ")).toBe("Ana");
    expect(firstName("")).toBe("");
  });
});

describe("relativeTime", () => {
  const now = new Date("2026-12-08T12:00:00.000Z");
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

  it("is nothing under a minute (the caller says now), also for a clock ahead", () => {
    expect(relativeTime(ago(30_000), "pt-BR", now)).toBeNull();
    expect(relativeTime(ago(-60_000), "pt-BR", now)).toBeNull();
  });

  // The exact abbreviation is the runtime's (ICU): "min" or "min.".
  it("counts minutes, hours and days", () => {
    expect(relativeTime(ago(14 * 60_000), "pt-BR", now)).toMatch(
      /^há 14 min\.?$/,
    );
    expect(relativeTime(ago(3 * 3_600_000), "pt-BR", now)).toMatch(/^há 3 h/);
    expect(relativeTime(ago(2 * 86_400_000), "pt-BR", now)).toMatch(
      /^há 2 dias$/,
    );
    expect(relativeTime(ago(14 * 60_000), "en", now)).toMatch(/^14 min/);
  });

  it("is the day past a week", () => {
    const text = relativeTime(ago(10 * 86_400_000), "pt-BR", now);
    expect(text).toMatch(/28/);
    expect(text).toMatch(/nov/);
  });
});

describe("timeLeft", () => {
  const now = new Date("2026-12-08T12:00:00.000Z");
  const ahead = (ms: number) => new Date(now.getTime() + ms).toISOString();

  it("counts down in days, hours and minutes, never zero", () => {
    expect(timeLeft(ahead(71.9 * 3_600_000), "pt-BR", now)).toMatch(
      /^em 3 dias$/,
    );
    expect(timeLeft(ahead(5.5 * 3_600_000), "pt-BR", now)).toMatch(/^em 5 h/);
    expect(timeLeft(ahead(10_000), "pt-BR", now)).toMatch(/^em 1 min/);
  });

  it("is nothing past the deadline", () => {
    expect(timeLeft(ahead(0), "pt-BR", now)).toBeNull();
    expect(timeLeft(ahead(-1), "pt-BR", now)).toBeNull();
  });
});

describe("timelineStep", () => {
  const decided = makeAiAction({
    status: "approved",
    decidedBy: { id: "u1", name: "Ana Souza" },
    decidedVia: "dashboard",
  });

  it("opens with the agent's request", () => {
    expect(timelineStep(event("requested"), decided).phrase).toEqual({
      key: "timeline.requested",
      params: { agent: "SDR Bot" },
    });
  });

  it("says who answered, what and where", () => {
    expect(
      timelineStep(
        event("decided", { decision: "approved", via: "whatsapp" }),
        decided,
      ),
    ).toMatchObject({
      tone: "done",
      phrase: {
        key: "timeline.approved.whatsapp",
        params: { name: "Ana Souza" },
      },
    });
    expect(
      timelineStep(
        event("decided", { decision: "refused", via: "dashboard" }),
        { ...decided, status: "refused" },
      ),
    ).toMatchObject({
      tone: "bad",
      phrase: { key: "timeline.refused.dashboard" },
    });
    expect(
      timelineStep(event("assumed", { via: "dashboard" }), {
        ...decided,
        status: "handoff_assumed",
      }).phrase.key,
    ).toBe("timeline.assumed.dashboard");
  });

  it("keeps the approval of an action that failed afterwards", () => {
    expect(
      timelineStep(
        event("decided", { decision: "approved", via: "dashboard" }),
        {
          ...decided,
          status: "failed",
        },
      ).phrase.key,
    ).toBe("timeline.approved.dashboard");
  });

  it("tells an adjustment from a refusal, by who asked for it", () => {
    expect(
      timelineStep(
        event(
          "decided",
          { decision: "refused", via: "dashboard", adjust: true },
          { id: "u2", name: "Bia Lima" },
        ),
        { ...decided, status: "refused" },
      ),
    ).toMatchObject({
      tone: "bad",
      phrase: {
        key: "timeline.adjust.dashboard",
        params: { name: "Bia Lima" },
      },
    });
  });

  it("says who gave back, confirmed or ran again, and who cancelled", () => {
    const by = { id: "u1", name: "Ana Souza" };
    for (const type of ["closed", "confirmed", "retried"] as const) {
      expect(timelineStep(event(type, null, by), decided).phrase).toEqual({
        key: `timeline.${type}.by`,
        params: { name: "Ana Souza" },
      });
      expect(timelineStep(event(type), decided).phrase.key).toBe(
        `timeline.${type}.anonymous`,
      );
    }
    expect(
      timelineStep(event("cancelled", { by: "agent" }), decided).phrase.key,
    ).toBe("timeline.cancelled.agent");
    expect(
      timelineStep(event("cancelled", { by: "agent_off" }), decided).phrase.key,
    ).toBe("timeline.cancelled.agentOff");
  });

  it("drops the name when the person is not known", () => {
    expect(
      timelineStep(event("decided", { decision: "approved" }), {
        ...decided,
        decidedBy: null,
      }).phrase,
    ).toEqual({ key: "timeline.approved.anonymous" });
  });

  it("gives the rest a plain label, red for what went wrong", () => {
    const of = (type: Parameters<typeof event>[0]) => {
      const step = timelineStep(event(type), decided);
      return [step.phrase.key, step.tone];
    };
    expect(of("executed")).toEqual(["timeline.executed", "done"]);
    expect(of("failed")).toEqual(["timeline.failed", "bad"]);
    expect(of("expired")).toEqual(["timeline.expired", "bad"]);
    expect(of("interrupted")).toEqual(["timeline.interrupted", "bad"]);
    expect(of("notice_sent")).toEqual(["timeline.noticeSent", "done"]);
    expect(of("notice_failed")).toEqual(["timeline.noticeFailed", "bad"]);
    expect(of("webhook_sent")).toEqual(["timeline.webhookSent", "done"]);
    expect(of("webhook_failed")).toEqual(["timeline.webhookFailed", "bad"]);
  });
});
