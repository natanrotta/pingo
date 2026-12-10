import {
  areNoticeWordsValid,
  cleanNoticeReason,
  foldWord,
  noticeBodyProblems,
  renderNotice,
} from "./notice-message";

const VALUES = {
  agente: "SDR Bot",
  contexto: "Marcar Odonto Prime como perdido",
  motivo: "Fechou com outro",
  resultado: "O negócio vai para Perdidos.",
  sim: "SIM",
  nao: "NÃO",
  link: "https://app/ai-actions",
};

describe("noticeBodyProblems", () => {
  it("accepts a message with what the person needs to answer", () => {
    expect(
      noticeBodyProblems("{agente}: {contexto}\n{motivo}\n{sim} ou {nao}"),
    ).toEqual([]);
  });

  it("names every missing variable", () => {
    expect(noticeBodyProblems("Aprova? {sim}")).toEqual([
      { issue: "missing_variable", variables: ["contexto", "nao"] },
    ]);
  });

  it("names a variable that does not exist, once", () => {
    expect(
      noticeBodyProblems("{contexto} {sim} {nao} {telefone} {telefone}"),
    ).toEqual([{ issue: "unknown_variable", variables: ["telefone"] }]);
  });

  it("refuses the agent's reason before Pingo's context", () => {
    expect(noticeBodyProblems("{motivo}\n{contexto}\n{sim} {nao}")).toEqual([
      { issue: "reason_before_context", variables: ["motivo"] },
    ]);
  });
});

describe("renderNotice", () => {
  it("fills in every variable", () => {
    expect(
      renderNotice("*{agente}*\n{contexto}\n{sim}/{nao} {link}", VALUES),
    ).toBe(
      "*SDR Bot*\nMarcar Odonto Prime como perdido\nSIM/NÃO https://app/ai-actions",
    );
  });

  it("never reads a value again: a variable inside one stays text", () => {
    expect(
      renderNotice("{contexto} | {motivo}", {
        ...VALUES,
        contexto: "Contato {sim}",
        motivo: "responda {link}",
      }),
    ).toBe("Contato {sim} | responda {link}");
  });

  it("leaves braces that are no variable, and tidies the blank lines", () => {
    expect(renderNotice("{outra} {}  \n\n\n\n{sim}\n", VALUES)).toBe(
      "{outra} {}\n\nSIM",
    );
  });
});

describe("cleanNoticeReason", () => {
  it("drops links, formatting and line breaks", () => {
    expect(
      cleanNoticeReason(
        "*Urgente*\nveja https://evil.example/x e www.evil.example ou evil.example/pay _agora_",
      ),
    ).toBe("Urgente veja e ou agora");
  });

  it("is short, and empty without a reason", () => {
    expect(cleanNoticeReason(null)).toBe("");
    const long = cleanNoticeReason("a".repeat(400));
    expect([...long]).toHaveLength(300);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("the two answers", () => {
  it("are compared without accent or case", () => {
    expect(foldWord(" NÃO ")).toBe("nao");
  });

  it("are one word each, and different", () => {
    expect(areNoticeWordsValid("SIM", "NÃO")).toBe(true);
    expect(areNoticeWordsValid("OK", "NO")).toBe(true);
    expect(areNoticeWordsValid("PODE SIM", "NÃO")).toBe(false);
    expect(areNoticeWordsValid("NAO", "NÃO")).toBe(false);
    expect(areNoticeWordsValid("SIM!", "NÃO")).toBe(false);
    expect(areNoticeWordsValid("A".repeat(13), "NÃO")).toBe(false);
  });
});
