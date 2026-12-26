import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { Pipeline } from "../entity/pipeline.entity";
import type { PipelineStage } from "../entity/pipeline-stage.entity";

export interface CreatePipelineData {
  groupId: string;
  name: string;
}

/** A pipeline in the selector. */
export interface PipelineSummary {
  pipeline: Pipeline;
  dealCount: number;
  stageCount: number;
}

/** A name is one pipeline's per account, whatever its case (409
 *  `PIPELINE_NAME_TAKEN`). The group is the caller's to check is the
 *  account's. */
export interface IPipelinesRepository {
  findById(accountId: string, id: string): Promise<Pipeline | null>;
  /** Every pipeline of the account by position, with its counts. */
  listSummaries(accountId: string): Promise<PipelineSummary[]>;
  /** After the group's last pipeline, born with `Pipeline.initialStages()`,
   *  in one transaction. */
  create(
    accountId: string,
    data: CreatePipelineData,
  ): Promise<{ pipeline: Pipeline; stages: PipelineStage[] }>;
  /** A pipeline moved to another group goes after its last one. Null when it
   *  is not the account's. */
  update(
    accountId: string,
    id: string,
    changes: Partial<CreatePipelineData>,
  ): Promise<Pipeline | null>;
  /** Days a deal may stay in a stage, or null. Null when the pipeline is not
   *  the account's. */
  setStalledDays(
    accountId: string,
    id: string,
    days: number | null,
  ): Promise<Pipeline | null>;
  /** With its stages and deals, each deal with its event; false when it is
   *  not the account's. */
  delete(accountId: string, id: string, origin: ChangeOrigin): Promise<boolean>;
}
