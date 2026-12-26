import { describe, expect, it } from "vitest";
import type { TFunction } from "i18next";
import {
  HISTORY_EVENT_TYPES,
  type AccountEventDTO,
  type AccountEventPayloads,
  type AccountEventType,
  type HistoryEventType,
} from "@pingo/shared-types";
import i18n from "@/shared/i18n";
import en from "@/shared/i18n/locales/en";
import es from "@/shared/i18n/locales/es";
import { activityActor, activityDeal, activityText } from "./activityText";

type Translate = TFunction<["activity", "common", "contacts"]>;
const translator = (language: string) =>
  i18n.getFixedT(language, ["activity", "common", "contacts"]) as Translate;
const t = translator("pt-BR");

const USER = { type: "user", id: "u1", name: "Natan" } as const;
const SDR = { type: "agent", id: "a1", name: "SDR Bot", color: 2 } as const;
const VIP = { id: "t1", label: "VIP" };
const HOT = { id: "t2", label: "Quente" };
const CPF = { id: "f1", label: "CPF" };

const event = <Type extends AccountEventType>(
  type: Type,
  payload: AccountEventPayloads[Type],
  rest: Partial<Omit<AccountEventDTO, "type" | "payload">> = {},
) =>
  ({
    id: "e1",
    actor: null,
    source: "dashboard",
    aiActionId: null,
    pipelineName: null,
    occurredAt: "2026-12-01T12:00:00.000Z",
    ...rest,
    type,
    payload,
  }) as AccountEventDTO;

/** The text with plain spaces: a money value has a narrow one. */
const text = <Type extends AccountEventType>(
  type: Type,
  payload: AccountEventPayloads[Type],
) => activityText(event(type, payload), t).replace(/\s/g, " ");

const template = { id: "m1", name: "Dados pessoais" };
const at = { stageId: "s1", stageName: "Proposta" };
const inbound = { pipelineId: "p1", pipelineName: "Inbound" };

describe("activity text", () => {
  it("writes what happened to a deal with the names of the moment", () => {
    expect(text("deal.created", { ...inbound, ...at })).toBe(
      "Negócio criado em Inbound, na etapa Proposta",
    );
    expect(
      text("deal.stage_moved", {
        fromStageId: "s0",
        fromStageName: "Base",
        toStageId: "s1",
        toStageName: "Proposta",
      }),
    ).toBe("Movido de Base para Proposta");
    expect(text("deal.won", {})).toBe("Marcado como ganho");
    expect(text("deal.lost", { reason: null })).toBe("Marcado como perdido");
    expect(text("deal.lost", { reason: "Preço" })).toBe(
      "Marcado como perdido: Preço",
    );
    expect(text("deal.reopened", at)).toBe("Reaberto na etapa Proposta");
    expect(
      text("deal.removed", { pipelineName: "Inbound", stageName: "Base" }),
    ).toBe("Removido de Inbound (etapa Base)");
  });

  it("says who took a deal or a chat, from whom, and to whom it was passed on", () => {
    const taken = { to: SDR, from: null, taken: true };
    const takenFrom = { to: USER, from: SDR, taken: true };
    const passed = { to: USER, from: SDR, taken: false };
    const nobody = { to: null, from: SDR, taken: false };
    expect(text("deal.assigned", taken)).toBe("SDR Bot assumiu o negócio");
    expect(text("deal.assigned", takenFrom)).toBe(
      "Natan assumiu o negócio, que estava com SDR Bot",
    );
    expect(text("deal.assigned", passed)).toBe("Passado para Natan");
    expect(text("deal.assigned", nobody)).toBe("Ficou sem responsável");
    const chat = { channel: "WHATSAPP", chatId: "c1" } as const;
    expect(text("chat.assigned", { ...taken, ...chat })).toBe(
      "SDR Bot assumiu o chat · WhatsApp",
    );
    expect(text("chat.assigned", { ...takenFrom, ...chat })).toBe(
      "Natan assumiu o chat, que estava com SDR Bot · WhatsApp",
    );
    expect(text("chat.assigned", { ...passed, ...chat })).toBe(
      "Chat passado para Natan · WhatsApp",
    );
    expect(text("chat.assigned", { ...nobody, ...chat })).toBe(
      "Chat ficou sem responsável · WhatsApp",
    );
  });

  it("says who started a chat and where", () => {
    expect(
      text("chat.started", { by: "contact", channel: "WHATSAPP", chatId: "c" }),
    ).toBe("O contato iniciou um chat · WhatsApp");
    expect(
      text("chat.started", { by: "agent", channel: "INSTAGRAM", chatId: "c" }),
    ).toBe("Chat iniciado por um agente · Instagram");
  });

  it("writes what an agent asked for and how it ended", () => {
    const kind = "lose_deal";
    const title = "Marcar como perdido";
    expect(text("action.requested", { kind, title })).toBe(
      "Pediu aprovação: Marcar como perdido",
    );
    expect(text("handoff.opened", { title: "Cliente pediu desconto" })).toBe(
      "Passou para uma pessoa: Cliente pediu desconto",
    );
    expect(
      text("action.decided", { kind, outcome: "approved", via: "whatsapp" }),
    ).toBe("Pedido aprovado pelo WhatsApp");
    expect(
      text("action.decided", { kind, outcome: "refused", via: "dashboard" }),
    ).toBe("Pedido recusado pelo painel");
    expect(
      text("action.decided", {
        kind,
        outcome: "refused",
        via: "dashboard",
        adjust: true,
      }),
    ).toBe("Pediu um ajuste no pedido");
    expect(
      text("action.decided", { kind, outcome: "expired", via: null }),
    ).toBe("O pedido venceu sem resposta");
    expect(
      text("action.decided", { kind, outcome: "cancelled", via: null }),
    ).toBe("Pedido cancelado");
    expect(text("handoff.closed", { title: "Cliente pediu desconto" })).toBe(
      "Repasse encerrado: Cliente pediu desconto",
    );
    expect(text("handoff.assumed", { via: "dashboard" })).toBe(
      "Repasse assumido pelo painel",
    );
    expect(text("action.failed", { kind, title })).toBe(
      "A ação falhou: Marcar como perdido",
    );
  });

  it("writes what happened to a contact", () => {
    expect(text("contact.created", { source: "CHANNEL" })).toBe(
      "Contato criado · Atendimento",
    );
    expect(text("contact.updated", { fields: ["name", "email"] })).toBe(
      "Campos alterados: nome, e-mail",
    );
    expect(text("contact.merged", { fromContactId: "c2" })).toBe(
      "Outro cadastro da mesma pessoa foi unido a este",
    );
    expect(text("contact.deleted", {})).toBe("Contato excluído");
  });

  it("writes tags and the value", () => {
    expect(text("contact.tagged", { tags: [VIP] })).toBe(
      "Etiqueta adicionada: VIP",
    );
    expect(text("deal.untagged", { tags: [VIP, HOT] })).toBe(
      "Etiquetas retiradas: VIP, Quente",
    );
    const value = (from: number | null, to: number | null) =>
      text("deal.updated", { valueCents: { from, to } });
    expect(value(null, 0)).toBe("Valor definido em R$ 0,00");
    expect(value(100_00, 250_50)).toBe(
      "Valor alterado de R$ 100,00 para R$ 250,50",
    );
    expect(value(100_00, null)).toBe("Valor removido (era R$ 100,00)");
  });

  it("says which custom fields changed, and what became of a template", () => {
    expect(text("deal.updated", { customFields: [CPF] })).toBe(
      "Campo alterado: CPF",
    );
    const became = (change: "linked" | "unlinked" | "upgraded") =>
      text("contact.updated", { template: { ...template, change } });
    expect(became("linked")).toBe("Modelo de campos Dados pessoais adicionado");
    expect(became("unlinked")).toBe("Modelo de campos Dados pessoais retirado");
    expect(became("upgraded")).toBe(
      "Modelo de campos Dados pessoais atualizado",
    );
    expect(
      text("deal.updated", {
        template: { ...template, change: "field_removed" },
        customFields: [CPF],
      }),
    ).toBe("Campo CPF retirado do modelo Dados pessoais");
  });

  it("names the author: the user, the agent, the contact that wrote first, the API, or Pingo", () => {
    const actor = (rest: Partial<Omit<AccountEventDTO, "type" | "payload">>) =>
      activityActor(event("deal.won", {}, rest), t);
    expect(actor({ actor: USER })).toBe("Natan");
    expect(actor({ actor: SDR })).toBe("SDR Bot");
    expect(actor({})).toBe("Pingo");
    expect(actor({ source: "import" })).toBe("Pingo");
    expect(actor({ source: "api" })).toBe("API");
    const started = event("chat.started", {
      by: "contact",
      channel: "WHATSAPP",
      chatId: "c1",
    });
    expect(activityActor(started, t)).toBe("Contato");
  });

  it("says which deal a line is about, but where the line names it", () => {
    const on = { pipelineName: "Inbound" };
    expect(activityDeal(event("deal.won", {}, on), t)).toBe(
      "Negócio em Inbound",
    );
    expect(activityDeal(event("deal.won", {}), t)).toBeNull();
    const created = { ...inbound, ...at };
    expect(activityDeal(event("deal.created", created, on), t)).toBeNull();
  });

  it("says which webhook a lead came through, and what it did not make", () => {
    const lead = { webhookId: "w1", webhookName: "Site" } as const;
    const read = (payload: AccountEventPayloads["lead.received"]) =>
      activityText(event("lead.received", payload), t);
    const fresh = read({
      ...lead,
      contact: "created",
      deal: "created",
      assignment: "assigned",
    });
    expect(fresh).toContain("Site");
    expect(fresh).not.toContain("·");
    const again = read({
      ...lead,
      contact: "reused",
      deal: "reused",
      assignment: "unavailable",
    });
    expect(again.split(" · ")).toHaveLength(3);
  });

  it("has a text for every event in every language", () => {
    const assigned = { to: USER, from: null, taken: false };
    const chat = { channel: "WHATSAPP", chatId: "c1" } as const;
    const payloads: Pick<AccountEventPayloads, HistoryEventType> = {
      "contact.created": { source: "MANUAL" },
      "contact.updated": { fields: ["phone"] },
      "contact.tagged": { tags: [VIP] },
      "contact.untagged": { tags: [VIP] },
      "contact.merged": { fromContactId: "c2" },
      "contact.deleted": {},
      "deal.created": { ...inbound, ...at },
      "deal.updated": { valueCents: { from: 1, to: 2 } },
      "deal.tagged": { tags: [VIP] },
      "deal.untagged": { tags: [VIP] },
      "deal.stage_moved": {
        fromStageId: "s0",
        fromStageName: "Base",
        toStageId: "s1",
        toStageName: "Proposta",
      },
      "deal.won": {},
      "deal.lost": { reason: "Preço" },
      "deal.reopened": at,
      "deal.assigned": assigned,
      "deal.removed": { pipelineName: "Inbound", stageName: "Base" },
      "deal.stalled": {
        stageId: "s1",
        stageName: "Proposta",
        stageEnteredAt: "2026-12-01T10:00:00.000Z",
        stalledDays: 5,
      },
      "deal.note_added": { noteId: "n1" },
      "lead.received": {
        webhookId: "w1",
        webhookName: "Site",
        contact: "reused",
        deal: "created",
        assignment: "unavailable",
      },
      "chat.started": { by: "user", ...chat },
      "chat.assigned": { ...assigned, ...chat },
      "chat.updated": { fields: ["name", "avatar"], ...chat },
      "chat.deleted": chat,
      "action.requested": { kind: "lose_deal", title: "Perder" },
      "action.decided": { kind: "x", outcome: "refused", via: "whatsapp" },
      "action.failed": { kind: "x", title: "Perder" },
      "handoff.opened": { title: "Desconto" },
      "handoff.assumed": { via: "dashboard" },
      "handoff.closed": { title: "Desconto" },
    };
    for (const [language, bundle] of Object.entries({ en, es }))
      for (const [namespace, texts] of Object.entries(bundle))
        i18n.addResourceBundle(language, namespace, texts, true, true);
    const written = (language: string) =>
      HISTORY_EVENT_TYPES.map((type) =>
        activityText(event(type, payloads[type]), translator(language)),
      );
    const [pt, english, spanish] = ["pt-BR", "en", "es"].map(written);
    for (const line of [...pt!, ...english!, ...spanish!])
      expect(line).not.toMatch(/^$|\{\{|^\w+\.\w+(\.\w+)?$/);
    // None fell back to Portuguese (a lost deal reads the same in Spanish).
    HISTORY_EVENT_TYPES.forEach((type, index) => {
      expect(english![index], type).not.toBe(pt![index]);
      if (type !== "deal.lost")
        expect(spanish![index], type).not.toBe(pt![index]);
    });
  });
});
