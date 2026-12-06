import { InMemoryEmailTemplatesRepository } from "@modules/email-marketing/test/in-memory-email-templates.repository";
import { ListEmailTemplatesUseCase } from "./list-email-templates.use-case";

describe("ListEmailTemplatesUseCase", () => {
  it("lists the account's live templates, the most recently edited first", async () => {
    const templates = new InMemoryEmailTemplatesRepository();
    const old = templates.seed({ accountId: "a", name: "Velho" });
    templates.seed({ accountId: "a", name: "Novo" });
    const gone = templates.seed({ accountId: "a", name: "Apagado" });
    templates.seed({ accountId: "b", name: "Alheio" });
    await templates.softDelete("a", gone.id);
    await templates.update("a", old.id, { subject: "editado" });

    const names = (
      await new ListEmailTemplatesUseCase(templates).execute("a")
    ).map((template) => template.name);
    expect(names).toEqual(["Velho", "Novo"]);
  });
});
