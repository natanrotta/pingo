import { parseNoticeReply } from "./notice-reply";

const WORDS = { yes: "SIM", no: "NÃO" };

describe("parseNoticeReply", () => {
  it.each([
    ["SIM", "approved"],
    ["sim", "approved"],
    [" Sim! ", "approved"],
    ["*SIM*", "approved"],
    ["NÃO", "refused"],
    ["nao", "refused"],
    ["Não.", "refused"],
  ])("%s decides %s", (text, decision) => {
    expect(parseNoticeReply(text, WORDS)).toEqual({ decision, code: null });
  });

  it("names a request by its code", () => {
    expect(parseNoticeReply("sim ab12", WORDS)).toEqual({
      decision: "approved",
      code: "AB12",
    });
    expect(parseNoticeReply("NÃO K7QP.", WORDS)).toEqual({
      decision: "refused",
      code: "K7QP",
    });
  });

  it.each([
    "",
    "ok",
    "sim, pode mandar",
    "acho que sim",
    "sim ab1",
    "sim ab12 agora",
    "yes",
    "simm",
  ])("%j decides nothing", (text) => {
    expect(parseNoticeReply(text, WORDS)).toBeNull();
  });

  it("uses the account's own words", () => {
    const words = { yes: "APROVO", no: "NEGO" };
    expect(parseNoticeReply("aprovo", words)?.decision).toBe("approved");
    expect(parseNoticeReply("nego", words)?.decision).toBe("refused");
    expect(parseNoticeReply("sim", words)).toBeNull();
  });
});
