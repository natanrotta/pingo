import {
  ACCOUNT,
  setupNotices,
} from "@modules/ai-actions/test/notices-harness";
import { ErrorCodes } from "@shared/error/error-codes";

describe("PreviewNoticeUseCase", () => {
  it("shows each notice about an example request", async () => {
    const { preview } = await setupNotices();
    const approval = await preview.execute(ACCOUNT, { type: "approval" });
    expect(approval.text).toContain("*SDR Bot* precisa da sua aprovação");
    expect(approval.text).toContain("*SIM* para aprovar");
    expect(approval.text).toContain("_Pedido AB12 · vale por 72 horas_");

    expect(
      (await preview.execute(ACCOUNT, { type: "handoff" })).text,
    ).toContain("passou um atendimento para você");
    expect(
      (await preview.execute(ACCOUNT, { type: "failure" })).text,
    ).toContain("A conexão de e-mail está inválida.");
  });

  it("uses what is on the form over what was saved", async () => {
    const { preview, update } = await setupNotices();
    await update.execute(ACCOUNT, {
      body: "Salvo: {contexto} {sim} {nao}",
      yesWord: "OK",
    });
    expect(
      (await preview.execute(ACCOUNT, { type: "approval" })).text,
    ).toContain("Salvo: ");
    const typed = await preview.execute(ACCOUNT, {
      type: "approval",
      body: "Digitado: {contexto} {sim} {nao}",
      noWord: "NEGO",
    });
    expect(typed.text).toContain("Digitado: ");
    expect(typed.text).toContain("OK NEGO");
  });

  it("refuses what could not be saved", async () => {
    const { preview } = await setupNotices();
    await expect(
      preview.execute(ACCOUNT, { type: "approval", body: "sem variáveis" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AI_NOTICE_BODY_INVALID });
    await expect(
      preview.execute(ACCOUNT, { type: "approval", yesWord: "NAO" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AI_NOTICE_WORDS_INVALID });
  });
});
