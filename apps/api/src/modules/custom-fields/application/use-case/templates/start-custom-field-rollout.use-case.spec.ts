import { CustomFieldRollouts } from "@modules/custom-fields/application/service/custom-field-rollouts";
import { FakeCustomFieldRolloutQueue } from "@modules/custom-fields/test/fake-custom-field-rollout-queue";
import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { mockLoggerProvider } from "@test/mocks/providers.mock";
import { ErrorCodes } from "@shared/error/error-codes";
import { GetCustomFieldTemplateUseCase } from "./get-custom-field-template.use-case";
import { StartCustomFieldRolloutUseCase } from "./start-custom-field-rollout.use-case";

describe("StartCustomFieldRolloutUseCase", () => {
  const templates = new InMemoryCustomFieldTemplatesRepository();
  const queue = new FakeCustomFieldRolloutQueue();
  const sut = new StartCustomFieldRolloutUseCase(
    templates,
    new CustomFieldRollouts(queue, templates, mockLoggerProvider()),
    new GetCustomFieldTemplateUseCase(templates),
  );
  const { id } = templates.seed();

  it("does not find another account's, and asks for nothing", async () => {
    await expect(sut.execute("b", id)).rejects.toMatchObject({
      code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_NOT_FOUND,
    });
    expect(queue.runs).toEqual([]);
  });

  it("marks the template and asks for its job", async () => {
    await expect(sut.execute("a", id)).resolves.toMatchObject({
      id,
      outdatedCount: 3,
    });
    expect(queue.runs).toEqual([{ accountId: "a", templateId: id }]);
  });
});
