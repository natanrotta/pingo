import type { TagColor } from "@pingo/shared-types";
import type { PipelineGroup } from "../entity/pipeline-group.entity";

export interface CreatePipelineGroupData {
  name: string;
  color: TagColor;
  emoji: string;
}

/** A name is one group's per account, whatever its case (409
 *  `PIPELINE_GROUP_NAME_TAKEN`). */
export interface IPipelineGroupsRepository {
  /** By position. */
  list(accountId: string): Promise<PipelineGroup[]>;
  findById(accountId: string, id: string): Promise<PipelineGroup | null>;
  /** After the account's last group. */
  create(
    accountId: string,
    data: CreatePipelineGroupData,
  ): Promise<PipelineGroup>;
}
