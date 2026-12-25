import { setupNotices } from "@modules/ai-actions/test/notices-harness";

const SUBJECT = {
  agentName: "SDR *Bot*",
  kind: "lose_deal" as const,
  title: "Marcar Odonto Prime como perdido",
  summary: "Motivo: Preço",
  targetLabel: "Odonto Prime · Inbound",
  reason: "Fechou com outro. Veja https://evil.example/x",
  error: null,
  code: "K7QP",
};
const DEFAULT = { body: null, yesWord: null, noWord: null };

describe("NoticeMessageBuilder", () => {
  it("writes the approval with the context, the cleaned reason, the result and the code", async () => {
    const { builder } = await setupNotices();
    const text = builder.compose("approval", SUBJECT, DEFAULT, "pt-BR");

    expect(text).toContain("*SDR Bot* precisa da sua aprovação");
    expect(text).toContain("*Marcar Odonto Prime como perdido*\nMotivo: Preço");
    expect(text).toContain("Fechou com outro. Veja");
    expect(text).not.toContain("evil.example");
    expect(text).toContain(builder.effectOf("lose_deal", "pt-BR"));
    expect(text).toContain("*SIM* para aprovar\n*NÃO* para recusar");
    expect(text.endsWith("_Pedido K7QP · vale por 72 horas_")).toBe(true);
  });

  it("uses the account's message and words, and still names the code", async () => {
    const { builder } = await setupNotices();
    const text = builder.compose(
      "approval",
      { ...SUBJECT, reason: null },
      {
        body: "{contexto}\n{motivo}\n{sim}/{nao}",
        yesWord: "OK",
        noWord: "NEGO",
      },
      "pt-BR",
    );
    expect(text).toBe(
      "*Marcar Odonto Prime como perdido*\nMotivo: Preço\nOdonto Prime · Inbound\nO agente não informou o motivo.\nOK/NEGO\n\n_Pedido K7QP · vale por 72 horas_",
    );
  });

  it("the handoff and the failure are fixed texts with a link, and no code", async () => {
    const { builder } = await setupNotices();
    const handoff = builder.compose(
      "handoff",
      { ...SUBJECT, kind: "handoff" },
      { ...DEFAULT, body: "{contexto} {sim} {nao}" },
      "pt-BR",
    );
    expect(handoff).toContain("passou um atendimento para você");
    expect(handoff).toContain("http://localhost:3000/ai-actions");
    expect(handoff).not.toContain("K7QP");

    const failure = builder.compose(
      "failure",
      { ...SUBJECT, error: "A conexão caiu" },
      DEFAULT,
      "pt-BR",
    );
    expect(failure).toContain("*O que deu errado*\nA conexão caiu");
    expect(failure).toContain("http://localhost:3000/ai-actions?tab=history");
  });

  it("the link opens the request itself, when there is one", async () => {
    const { builder } = await setupNotices();
    expect(builder.link("handoff", "a-1")).toBe(
      "http://localhost:3000/ai-actions?action=a-1",
    );
    expect(builder.link("failure", "a-1")).toBe(
      "http://localhost:3000/ai-actions?tab=history&action=a-1",
    );
    expect(builder.link("approval")).toBe("http://localhost:3000/ai-actions");
  });

  it("follows the language of the account", async () => {
    const { builder } = await setupNotices();
    expect(builder.words(DEFAULT, "en")).toEqual({ yes: "YES", no: "NO" });
    expect(builder.words({ ...DEFAULT, yesWord: "OK" }, "en").yes).toBe("OK");
  });

  it("lists the requests that wait, each with the answer that names it", async () => {
    const { builder } = await setupNotices();
    const text = builder.which(
      [
        { code: "AB12", title: "Um" },
        { code: "CD34", title: "Dois" },
      ],
      3,
      { yes: "SIM", no: "NÃO" },
      "pt-BR",
    );
    expect(text).toContain("Há 3 pedidos aguardando");
    expect(text).toContain("SIM AB12 ou NÃO AB12: Um");
    expect(text).toContain("SIM CD34 ou NÃO CD34: Dois");
    expect(text).toContain("E mais 1 no painel");
  });

  it("has an example for each notice", async () => {
    const { builder } = await setupNotices();
    expect(builder.sample("approval", "pt-BR")).toMatchObject({
      kind: "lose_deal",
      code: "AB12",
      error: null,
    });
    expect(builder.sample("handoff", "pt-BR").kind).toBe("handoff");
    expect(builder.sample("failure", "pt-BR")).toMatchObject({
      reason: null,
      error: "A conexão de e-mail está inválida.",
    });
  });
});
