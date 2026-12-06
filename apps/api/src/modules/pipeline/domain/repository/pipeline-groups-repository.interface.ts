import type { TagColor } from "@pingo/shared-types";
import type { PipelineGroup } from "../entity/pipeline-group.entity";

export interface CreatePipelineGroupData {
  name: string;
  color: TagColor;
  emoji: string;
}

/** The default group's, made on the account's first visit. */
export const DEFAULT_PIPELINE_GROUP: CreatePipelineGroupData = {
  name: "Geral",
  color: "gray",
  emoji: "🚀",
};

/** A name is one group's per account, whatever its case (409
 *  `PIPELINE_GROUP_NAME_TAKEN`). */
export interface IPipelineGroupsRepository {
  /** The default first, then by position. */
  list(accountId: string): Promise<PipelineGroup[]>;
  findById(accountId: string, id: string): Promise<PipelineGroup | null>;
  /** The account's default group, made (`DEFAULT_PIPELINE_GROUP`) when it has
   *  none yet; safe to call at the same time. */
  ensureDefault(accountId: string): Promise<PipelineGroup>;
  /** After the account's last group. */
  create(
    accountId: string,
    data: CreatePipelineGroupData,
  ): Promise<PipelineGroup>;
  /** Null when it is not the account's. */
  update(
    accountId: string,
    id: string,
    changes: Partial<CreatePipelineGroupData>,
  ): Promise<PipelineGroup | null>;
  /** Its pipelines go after the last one of `defaultGroupId`, then it goes,
   *  in one transaction; false when it is not the account's. */
  delete(
    accountId: string,
    id: string,
    defaultGroupId: string,
  ): Promise<boolean>;
}
