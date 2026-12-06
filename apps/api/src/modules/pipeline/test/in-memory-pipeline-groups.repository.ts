import { randomUUID } from "node:crypto";
import {
  PipelineGroup,
  type PipelineGroupProps,
} from "@modules/pipeline/domain/entity/pipeline-group.entity";
import type {
  CreatePipelineGroupData,
  IPipelineGroupsRepository,
} from "@modules/pipeline/domain/repository/pipeline-groups-repository.interface";
import { pipelineGroupNameTaken } from "@modules/pipeline/domain/value-object/pipeline-errors";

/** In-memory groups for specs, with the name unique per account whatever its
 *  case. */
export class InMemoryPipelineGroupsRepository implements IPipelineGroupsRepository {
  readonly rows = new Map<string, PipelineGroupProps>();

  private ofAccount(accountId: string): PipelineGroupProps[] {
    return [...this.rows.values()]
      .filter((row) => row.accountId === accountId)
      .sort((a, b) => a.position - b.position);
  }

  async list(accountId: string): Promise<PipelineGroup[]> {
    return this.ofAccount(accountId).map((row) => new PipelineGroup(row));
  }

  async findById(accountId: string, id: string): Promise<PipelineGroup | null> {
    const row = this.rows.get(id);
    return row?.accountId === accountId ? new PipelineGroup(row) : null;
  }

  async create(
    accountId: string,
    data: CreatePipelineGroupData,
  ): Promise<PipelineGroup> {
    const groups = this.ofAccount(accountId);
    if (
      groups.some((row) => row.name.toLowerCase() === data.name.toLowerCase())
    ) {
      throw pipelineGroupNameTaken();
    }
    const now = new Date();
    const props: PipelineGroupProps = {
      id: randomUUID(),
      accountId,
      ...data,
      isDefault: false,
      position: (groups.at(-1)?.position ?? -1) + 1,
      createdAt: now,
      updatedAt: now,
    };
    this.rows.set(props.id, props);
    return new PipelineGroup(props);
  }
}
