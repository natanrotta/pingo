import { FakeCustomFieldErasureQueue } from "@modules/custom-fields/test/fake-custom-field-erasure-queue";
import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { mockLoggerProvider } from "@test/mocks/providers.mock";
import { DeleteCustomFieldTemplateUseCase } from "./delete-custom-field-template.use-case";

describe("DeleteCustomFieldTemplateUseCase", () => {
  const setup = () => {
    const templates = new InMemoryCustomFieldTemplatesRepository();
    const queue = new FakeCustomFieldErasureQueue();
    const logger = mockLoggerProvider();
    const sut = new DeleteCustomFieldTemplateUseCase(templates, queue, logger);
    return { sut, queue, logger, templates, id: templates.seed().id };
  };

  it("deletes a template of the account, once, and asks for its erasure", async () => {
    const { sut, queue, id } = setup();
    const notFound = { code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_NOT_FOUND };
    await expect(sut.execute("b", id)).rejects.toMatchObject(notFound);
    expect(queue.runs).toEqual([]);
    await sut.execute("a", id);
    await expect(sut.execute("a", id)).rejects.toMatchObject(notFound);
    expect(queue.runs).toEqual([{ accountId: "a", templateId: id }]);
  });

  it("is deleted even when the queue does not answer", async () => {
    const { sut, queue, logger, templates, id } = setup();
    vi.spyOn(queue, "run").mockRejectedValue(new Error("offline"));
    await expect(sut.execute("a", id)).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledOnce();
    expect(await templates.erasuresInternal()).toEqual([
      { accountId: "a", id },
    ]);
  });
});
