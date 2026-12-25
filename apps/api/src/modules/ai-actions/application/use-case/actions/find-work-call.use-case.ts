import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { agentWorkNotFound } from "@modules/ai-actions/application/use-case/works/agent-work-errors";
import type { AiAction } from "@modules/ai-actions/domain/entity/ai-action.entity";
import type { IAgentWorksRepository } from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import type {
  IAiActionsRepository,
  WorkCall,
} from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import { workCallOf } from "./run-agent-action.use-case";

export interface FindWorkCallInput {
  accountId: string;
  agentId: string;
  workId: string;
  tool: string;
  /** As they came: nothing was read with them yet. */
  args: unknown;
}

export interface FindWorkCallOutput {
  work: WorkCall;
  /** Null when this is the first time. */
  earlier: AiAction | null;
}

/**
 * Before a call that names a work is even understood: that the work is the
 * agent's, and whether the same call was made for it. Read first because what
 * it did may be why it would be refused now (the deal is gone).
 */
@injectable()
export class FindWorkCallUseCase {
  constructor(
    @inject(DI_TOKENS.AgentWorksRepository)
    private readonly works: IAgentWorksRepository,
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
  ) {}

  async execute({
    accountId,
    agentId,
    workId,
    tool,
    args,
  }: FindWorkCallInput): Promise<FindWorkCallOutput> {
    if (!(await this.works.findById({ accountId, agentId }, workId))) {
      throw agentWorkNotFound();
    }
    const work = { workId, call: workCallOf(tool, args) };
    return {
      work,
      earlier: await this.actions.findByWorkCall(accountId, work),
    };
  }
}
