import { InMemoryDealsRepository } from "./in-memory-deals.repository";
import { InMemoryPipelineGroupsRepository } from "./in-memory-pipeline-groups.repository";
import { InMemoryPipelineStagesRepository } from "./in-memory-pipeline-stages.repository";
import { InMemoryPipelinesRepository } from "./in-memory-pipelines.repository";

/** The four in-memory repositories, wired to each other like the database:
 *  a deleted group's origins move, a deleted origin takes its stages and
 *  deals, a deleted stage's deals go to Base. */
export function pipelineWorld() {
  const groups = new InMemoryPipelineGroupsRepository();
  const stages = new InMemoryPipelineStagesRepository();
  const deals = new InMemoryDealsRepository();
  const pipelines = new InMemoryPipelinesRepository(stages, deals);
  groups.pipelines = pipelines;
  stages.deals = deals;
  deals.stages = stages;
  return { groups, stages, deals, pipelines };
}

/** A world with one origin of account "a" (Base and Concluído only) and its
 *  contact "c1". */
export async function boardWorld() {
  const world = pipelineWorld();
  const group = await world.groups.ensureDefault("a");
  const created = await world.pipelines.create("a", {
    groupId: group.id,
    name: "Inbound",
  });
  const [base, done] = created.stages;
  if (!base || !done) throw new Error("An origin without Base or Concluído");
  world.deals.addContact({ id: "c1", name: "Ana" });
  return { ...world, pipelineId: created.pipeline.id, base, done };
}
