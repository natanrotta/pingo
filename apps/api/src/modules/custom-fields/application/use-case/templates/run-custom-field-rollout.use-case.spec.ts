import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import {
  ROLLOUT_TURN,
  RunCustomFieldRolloutUseCase,
} from "./run-custom-field-rollout.use-case";

it("moves a turn, and finds nothing when it comes again", async () => {
  const templates = new InMemoryCustomFieldTemplatesRepository();
  const { id } = templates.seed();
  await templates.startRollout("a", id);
  const sut = new RunCustomFieldRolloutUseCase(templates);
  await expect(sut.execute("a", id)).resolves.toEqual({
    moved: ROLLOUT_TURN,
    isPending: false,
  });
  await expect(sut.execute("a", id)).resolves.toMatchObject({ moved: 0 });
});
