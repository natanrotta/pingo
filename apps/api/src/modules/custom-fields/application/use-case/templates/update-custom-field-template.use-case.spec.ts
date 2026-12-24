import { CustomFieldRollouts } from "@modules/custom-fields/application/service/custom-field-rollouts";
import type { CustomFieldTemplate } from "@modules/custom-fields/domain/entity/custom-field-template.entity";
import { FakeCustomFieldRolloutQueue } from "@modules/custom-fields/test/fake-custom-field-rollout-queue";
import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { mockLoggerProvider } from "@test/mocks/providers.mock";
import { ErrorCodes } from "@shared/error/error-codes";
import { GetCustomFieldTemplateUseCase } from "./get-custom-field-template.use-case";
import {
  type UpdateCustomFieldTemplateInput,
  UpdateCustomFieldTemplateUseCase,
} from "./update-custom-field-template.use-case";

describe("UpdateCustomFieldTemplateUseCase", () => {
  let templates: InMemoryCustomFieldTemplatesRepository;
  let template: CustomFieldTemplate;
  let queue: FakeCustomFieldRolloutQueue;
  let sut: UpdateCustomFieldTemplateUseCase;

  const field = {
    id: "cpf",
    label: "CPF",
    type: "TEXT" as const,
    options: [],
    isRequired: false,
    defaultValue: null,
  };
  const input = (
    overrides: Partial<UpdateCustomFieldTemplateInput> = {},
  ): UpdateCustomFieldTemplateInput => ({
    accountId: "a",
    id: template.id,
    updatedAt: template.updatedAt,
    name: "Novo nome",
    description: null,
    appliesToContacts: false,
    appliesToDeals: true,
    fields: [field],
    applyToLinked: false,
    ...overrides,
  });

  beforeEach(() => {
    templates = new InMemoryCustomFieldTemplatesRepository();
    template = templates.seed({ fields: [{ id: "cpf" }, { id: "rg" }] });
    queue = new FakeCustomFieldRolloutQueue();
    sut = new UpdateCustomFieldTemplateUseCase(
      templates,
      new CustomFieldRollouts(queue, templates, mockLoggerProvider()),
      new GetCustomFieldTemplateUseCase(templates),
    );
  });

  it("saves the whole template: a field left out is deleted", async () => {
    const saved = await sut.execute(input());
    expect(saved).toMatchObject({ name: "Novo nome", appliesToDeals: true });
    expect(saved.fields.map(({ id }) => id)).toEqual(["cpf"]);
    const [stored] = await templates.findByIds("a", [template.id]);
    expect(stored?.allFields.find(({ id }) => id === "rg")?.isDeleted).toBe(
      true,
    );
  });

  it("refuses to save over a version the user did not read", async () => {
    await sut.execute(input());
    await expect(sut.execute(input())).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_CHANGED,
    });
  });

  it("leaves the records it is linked to as they are, by default", async () => {
    await sut.execute(input());
    expect(templates.rollouts.size).toBe(0);
    expect(queue.runs).toEqual([]);
  });

  it("asks for the job that takes it to them, when the user wants it", async () => {
    await sut.execute(input({ applyToLinked: true }));
    expect(templates.rollouts).toContain(template.id);
    expect(queue.runs).toEqual([{ accountId: "a", templateId: template.id }]);
  });

  it("keeps the save when its job could not be asked for", async () => {
    vi.spyOn(queue, "run").mockRejectedValue(new Error("offline"));
    await expect(
      sut.execute(input({ applyToLinked: true })),
    ).resolves.toMatchObject({ name: "Novo nome" });
    expect(templates.rollouts.size).toBe(0);
  });

  it("makes a version only of what a record shows", async () => {
    template = templates.seed({
      id: template.id,
      name: "Novo nome",
      fields: [field],
    });
    const versionAfter = async (
      overrides: Partial<UpdateCustomFieldTemplateInput>,
    ) => {
      await sut.execute(input(overrides));
      [template] = (await templates.findByIds("a", [template.id])) as [
        CustomFieldTemplate,
      ];
      return template.version;
    };
    expect(await versionAfter({ appliesToContacts: true })).toBe(1);
    expect(
      await versionAfter({ fields: [{ ...field, defaultValue: "x" }] }),
    ).toBe(1);
    expect(
      await versionAfter({ fields: [{ ...field, isRequired: true }] }),
    ).toBe(2);
    expect(await versionAfter({ description: "Outra" })).toBe(3);
  });

  it("does not change an archived one", async () => {
    template = templates.seed({ id: template.id, isArchived: true });
    await expect(sut.execute(input())).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_ARCHIVED,
    });
  });

  it("does not find another account's", async () => {
    await expect(sut.execute(input({ accountId: "b" }))).rejects.toMatchObject({
      code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_NOT_FOUND,
    });
  });
});
