import { describe, expect, it } from "vitest";
import i18n from "@/shared/i18n";
import type { DealEvent } from "@/modules/pipeline/domain/entities/Pipeline";
import { dealEventActor, dealEventText } from "./dealHistory";

const t = i18n.getFixedT("pt-BR", "pipeline") as (key: string) => string;
const tc = i18n.getFixedT("pt-BR", "common") as (key: string) => string;

const USER = { type: "user", id: "u1", name: "Natan" } as const;
const SDR = { type: "agent", id: "a1", name: "SDR Bot", color: 2 } as const;

type Rest = Pick<DealEvent, "type" | "payload"> & Partial<DealEvent>;
const event = (rest: Rest): DealEvent =>
  ({
    id: "e1",
    actor: null,
    source: "dashboard",
    aiActionId: null,
    occurredAt: "2026-12-01T12:00:00.000Z",
    ...rest,
  }) as DealEvent;
const text = (rest: Rest) => dealEventText(event(rest), t, tc);

describe("deal history", () => {
  it("writes each event with the names of the moment", () => {
    expect(
      text({
        type: "deal_created",
        payload: {
          pipelineId: "p1",
          pipelineName: "Inbound",
          stageId: "s0",
          stageName: "Base",
        },
      }),
    ).toBe("Negócio criado em Inbound, na etapa Base");
    expect(
      text({
        type: "stage_moved",
        payload: {
          fromStageId: "s0",
          fromStageName: "Base",
          toStageId: "s1",
          toStageName: "Proposta",
        },
      }),
    ).toBe("Movido de Base para Proposta");
    expect(text({ type: "won", payload: {} })).toBe("Marcado como ganho");
    expect(text({ type: "lost", payload: { reason: null } })).toBe(
      "Marcado como perdido",
    );
    expect(text({ type: "lost", payload: { reason: "Preço" } })).toBe(
      "Marcado como perdido: Preço",
    );
    expect(
      text({
        type: "reopened",
        payload: { stageId: "s1", stageName: "Proposta" },
      }),
    ).toBe("Reaberto na etapa Proposta");
    expect(
      text({
        type: "removed",
        payload: { pipelineName: "Inbound", stageName: "Base" },
      }),
    ).toBe("Removido de Inbound (etapa Base)");
  });

  it("says who took the deal, from whom, and to whom it was passed on", () => {
    expect(text({ type: "assigned", payload: { to: SDR, from: null } })).toBe(
      "SDR Bot assumiu o negócio",
    );
    expect(text({ type: "assigned", payload: { to: USER, from: SDR } })).toBe(
      "Natan assumiu o negócio, que estava com SDR Bot",
    );
    expect(text({ type: "passed_on", payload: { to: USER, from: SDR } })).toBe(
      "Passado para Natan",
    );
    expect(text({ type: "passed_on", payload: { to: null, from: SDR } })).toBe(
      "Ficou sem responsável",
    );
  });

  it("says who started a chat and where", () => {
    expect(
      text({
        type: "chat_started",
        payload: { by: "contact", channel: "WHATSAPP", chatId: "c1" },
      }),
    ).toBe("O contato iniciou um chat · WhatsApp");
    expect(
      text({
        type: "chat_started",
        payload: { by: "agent", channel: "INSTAGRAM", chatId: "c1" },
      }),
    ).toBe("Chat iniciado por um agente · Instagram");
  });

  it("writes what an agent asked for and how it ended", () => {
    expect(
      text({
        type: "action_required",
        payload: {
          kind: "lose_deal",
          mode: "approval",
          title: "Marcar como perdido",
        },
      }),
    ).toBe("Pediu aprovação: Marcar como perdido");
    expect(
      text({
        type: "action_required",
        payload: {
          kind: "handoff",
          mode: "handoff",
          title: "Cliente pediu desconto",
        },
      }),
    ).toBe("Passou para uma pessoa: Cliente pediu desconto");
    expect(
      text({
        type: "action_resolved",
        payload: { kind: "lose_deal", outcome: "approved", via: "whatsapp" },
      }),
    ).toBe("Pedido aprovado pelo WhatsApp");
    expect(
      text({
        type: "action_resolved",
        payload: { kind: "handoff", outcome: "assumed", via: "dashboard" },
      }),
    ).toBe("Repasse assumido pelo painel");
    expect(
      text({
        type: "action_failed",
        payload: {
          kind: "lose_deal",
          title: "Marcar como perdido",
          error: null,
        },
      }),
    ).toBe("A ação falhou: Marcar como perdido");
  });

  it("names the author: the user, the agent, the contact that wrote first, or Pingo", () => {
    expect(
      dealEventActor(event({ type: "won", payload: {}, actor: USER }), t),
    ).toBe("Natan");
    expect(
      dealEventActor(event({ type: "won", payload: {}, actor: SDR }), t),
    ).toBe("SDR Bot");
    expect(dealEventActor(event({ type: "won", payload: {} }), t)).toBe(
      "Pingo",
    );
    expect(
      dealEventActor(
        event({
          type: "chat_started",
          payload: { by: "contact", channel: "WHATSAPP", chatId: "c1" },
        }),
        t,
      ),
    ).toBe("Contato");
  });
});
