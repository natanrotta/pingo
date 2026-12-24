import { FakeCustomFieldRolloutQueue } from "@modules/custom-fields/test/fake-custom-field-rollout-queue";
import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { mockLoggerProvider } from "@test/mocks/providers.mock";
import { CustomFieldRollouts } from "./custom-field-rollouts";

describe("CustomFieldRollouts", () => {
  it("asks for the job", async () => {
    const queue = new FakeCustomFieldRolloutQueue();
    const templates = new InMemoryCustomFieldTemplatesRepository();
    const sut = new CustomFieldRollouts(queue, templates, mockLoggerProvider());
    await sut.ask("a", "t1");
    expect(queue.runs).toEqual([{ accountId: "a", templateId: "t1" }]);
  });

  it("leaves the rollout as failed when the queue does not answer", async () => {
    const queue = new FakeCustomFieldRolloutQueue();
    vi.spyOn(queue, "run").mockRejectedValue(new Error("offline"));
    const templates = new InMemoryCustomFieldTemplatesRepository();
    const fail = vi.spyOn(templates, "failRollout");
    const logger = mockLoggerProvider();
    const sut = new CustomFieldRollouts(queue, templates, logger);
    await expect(sut.ask("a", "t1")).resolves.toBeUndefined();
    expect(fail).toHaveBeenCalledExactlyOnceWith("a", "t1");
    expect(logger.error).toHaveBeenCalledOnce();
  });
});
