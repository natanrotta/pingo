import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { PipelineStage } from "../entity/pipeline-stage.entity";
import type { WantedStage } from "../value-object/stages-plan";

export interface IPipelineStagesRepository {
  /** By position: Base first, Concluído last. */
  listByPipeline(
    accountId: string,
    pipelineId: string,
  ): Promise<PipelineStage[]>;
  /** How many deals each stage holds; a stage with none is left out. */
  countDeals(
    accountId: string,
    pipelineId: string,
  ): Promise<Map<string, number>>;
  /** Every stage between Base and Concluído, in order (`planStages`), under
   *  a lock on the pipeline: saves at the same time go one after the other.
   *  The deals of a stage left out go to the end of Base, each with its
   *  event. Null when the pipeline is not the account's. */
  save(
    accountId: string,
    pipelineId: string,
    wanted: WantedStage[],
    origin: ChangeOrigin,
  ): Promise<PipelineStage[] | null>;
}
