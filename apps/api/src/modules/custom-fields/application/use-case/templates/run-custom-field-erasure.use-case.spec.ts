import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import {
  ERASURE_TURN,
  RunCustomFieldErasureUseCase,
} from "./run-custom-field-erasure.use-case";

it("erases a turn, and finds nothing when it comes again", async () => {
  const templates = new InMemoryCustomFieldTemplatesRepository();
  const { id } = templates.seed();
  await templates.delete("a", id);
  const sut = new RunCustomFieldErasureUseCase(templates);
  await expect(sut.execute("a", id)).resolves.toEqual({
    erased: ERASURE_TURN,
    isPending: false,
  });
  await expect(sut.execute("a", id)).resolves.toMatchObject({ erased: 0 });
});
