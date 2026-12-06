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
  return { groups, stages, deals, pipelines };
}
