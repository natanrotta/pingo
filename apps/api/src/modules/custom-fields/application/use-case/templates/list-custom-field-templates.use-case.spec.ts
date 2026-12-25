import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { ListCustomFieldTemplatesUseCase } from "./list-custom-field-templates.use-case";

it("lists the account's templates by name", async () => {
  const templates = new InMemoryCustomFieldTemplatesRepository();
  templates.seed({ name: "Venda" });
  templates.seed({ name: "Cadastro" });
  templates.seed({ name: "Outra", accountId: "b" });
  const list = await new ListCustomFieldTemplatesUseCase(templates).execute(
    "a",
  );
  expect(list.map(({ name }) => name)).toEqual(["Cadastro", "Venda"]);
});
