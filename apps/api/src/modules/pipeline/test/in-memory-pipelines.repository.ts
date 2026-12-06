import { randomUUID } from "node:crypto";
import {
  Pipeline,
  type PipelineProps,
} from "@modules/pipeline/domain/entity/pipeline.entity";
import {
  PipelineStage,
  type PipelineStageProps,
} from "@modules/pipeline/domain/entity/pipeline-stage.entity";
import type {
  CreatePipelineData,
  IPipelinesRepository,
} from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { pipelineNameTaken } from "@modules/pipeline/domain/value-object/pipeline-errors";
import type { InMemoryPipelineStagesRepository } from "./in-memory-pipeline-stages.repository";

/** In-memory pipelines for specs: the name unique per account whatever its
 *  case, and the initial stages written to `stages`. */
export class InMemoryPipelinesRepository implements IPipelinesRepository {
  readonly rows = new Map<string, PipelineProps>();

  constructor(private readonly stages: InMemoryPipelineStagesRepository) {}

  async findById(accountId: string, id: string): Promise<Pipeline | null> {
    const row = this.rows.get(id);
    return row?.accountId === accountId ? new Pipeline(row) : null;
  }

  async create(
    accountId: string,
    data: CreatePipelineData,
  ): Promise<{ pipeline: Pipeline; stages: PipelineStage[] }> {
    const ofAccount = [...this.rows.values()].filter(
      (row) => row.accountId === accountId,
    );
    if (
      ofAccount.some(
        (row) => row.name.toLowerCase() === data.name.toLowerCase(),
      )
    ) {
      throw pipelineNameTaken();
    }
    const inGroup = ofAccount.filter((row) => row.groupId === data.groupId);
    const now = new Date();
    const props: PipelineProps = {
      id: randomUUID(),
      accountId,
      ...data,
      position: Math.max(-1, ...inGroup.map((row) => row.position)) + 1,
      createdAt: now,
      updatedAt: now,
    };
    this.rows.set(props.id, props);
    const stages = Pipeline.initialStages().map((stage) => {
      const row: PipelineStageProps = {
        id: randomUUID(),
        accountId,
        pipelineId: props.id,
        ...stage,
      };
      this.stages.rows.set(row.id, row);
      return new PipelineStage(row);
    });
    return { pipeline: new Pipeline(props), stages };
  }
}
