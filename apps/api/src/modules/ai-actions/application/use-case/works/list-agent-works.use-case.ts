import { inject, injectable } from "tsyringe";
import type { AgentWorksDTO, PlatformFeature } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ListAgentWorksDTO } from "@modules/ai-actions/application/dto/agent-work.dto";
import { agentNotFound } from "@modules/ai-actions/application/use-case/agents/agent-settings";
import type {
  AgentQueueRef,
  IAgentWorksRepository,
} from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import { decodeCursor, encodeCursor } from "@shared/util/page-cursor";

export interface ListAgentWorksInput extends AgentQueueRef, ListAgentWorksDTO {
  /** Of the connection that reads; an ADMIN reads everything. */
  modules?: readonly PlatformFeature[];
}

/** The queue of an agent and what went through it, the newest first. */
@injectable()
export class ListAgentWorksUseCase {
  constructor(
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.AgentWorksRepository)
    private readonly works: IAgentWorksRepository,
  ) {}

  async execute({
    accountId,
    agentId,
    open,
    cursor,
    limit,
    modules,
  }: ListAgentWorksInput): Promise<AgentWorksDTO> {
    if (!(await this.agents.findById(accountId, agentId))) {
      throw agentNotFound();
    }
    const position = cursor ? decodeCursor(cursor) : undefined;
    const { items, hasMore } = await this.works.list(
      { accountId, agentId },
      {
        limit,
        ...(open !== undefined && { open }),
        ...(modules && { modules }),
        ...(position && {
          cursor: { createdAt: position.at, id: position.id },
        }),
      },
    );
    const last = items.at(-1);
    return {
      items: items.map((work) => work.toJSON()),
      nextCursor:
        hasMore && last
          ? encodeCursor({ at: last.createdAt, id: last.id })
          : null,
    };
  }
}
