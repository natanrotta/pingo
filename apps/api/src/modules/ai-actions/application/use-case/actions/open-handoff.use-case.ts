import { inject, injectable } from "tsyringe";
import { AI_ACTION_HANDOFF_KIND } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { ActionNoticeService } from "@modules/ai-actions/application/service/action-notice.service";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import { newActionCode } from "@modules/ai-actions/domain/entity/ai-action.entity";
import type { IAgentWorkGateway } from "@modules/ai-actions/domain/provider/agent-work-gateway.interface";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import type { ActionDescription } from "@modules/ai-actions/domain/value-object/action-description";
import { agentOrigin } from "@modules/ai-actions/domain/value-object/actor";
import { ConflictError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export interface OpenHandoffInput {
  accountId: string;
  agent: Agent;
  tokenId: string | null;
  /** The chat or the deal it passes on: exactly one of the two ids is set. */
  description: ActionDescription;
  reason?: string | null;
  args: unknown;
}

export interface OpenHandoffOutput {
  actionId: string;
  code: string;
  /** True when the agent had already passed this one on. */
  duplicate: boolean;
}

/**
 * An agent passes a chat or a deal to the user. It stays with the agent until
 * the user takes it ("Assumir"); asking twice keeps one pending handoff.
 */
@injectable()
export class OpenHandoffUseCase {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(DI_TOKENS.AgentWorkGateway)
    private readonly work: IAgentWorkGateway,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
    @inject(ActionNoticeService)
    private readonly notices: ActionNoticeService,
  ) {}

  async execute(input: OpenHandoffInput): Promise<OpenHandoffOutput> {
    const { accountId, agent, description } = input;
    const { chatId, dealId } = description;
    // Only its own work can be passed on.
    if (chatId) await this.work.claimChat(accountId, chatId, agent.id);
    if (dealId) await this.work.claimDeal(accountId, dealId, agent.id);

    const target = chatId ? { chatId } : { dealId: dealId as string };
    const findOpen = async () =>
      (await this.actions.findOpenHandoffs(accountId, target)).find(
        (action) => action.agentId === agent.id,
      );
    const same = (open: NonNullable<Awaited<ReturnType<typeof findOpen>>>) => ({
      actionId: open.id,
      code: open.toJSON().code,
      duplicate: true,
    });
    const open = await findOpen();
    if (open) return same(open);

    const created = await this.actions.create({
      accountId,
      agentId: agent.id,
      tokenId: input.tokenId,
      kind: AI_ACTION_HANDOFF_KIND,
      mode: "handoff",
      status: "handoff_open",
      title: description.title,
      summary: description.summary ?? null,
      reason: input.reason?.trim() || null,
      args: input.args,
      chatId: chatId ?? null,
      dealId: dealId ?? null,
      contactId: description.contactId ?? null,
      pipelineId: description.pipelineId ?? null,
      targetType: description.target?.type ?? null,
      targetLabel: description.target?.label ?? null,
      body: description.body ?? null,
      code: newActionCode(),
    });
    if (!created) {
      // The same call ran twice at once: the other one made the row.
      const other = await findOpen();
      if (other) return same(other);
      throw new ConflictError(
        "The handoff is already open",
        undefined,
        ErrorCodes.AI_ACTION_NOT_PENDING,
      );
    }
    const action = created;
    if (dealId) {
      await this.work.recordDealEvent(accountId, dealId, {
        type: "action_required",
        payload: {
          kind: AI_ACTION_HANDOFF_KIND,
          mode: "handoff",
          title: action.title,
        },
        origin: agentOrigin(agent.id),
        aiActionId: action.id,
      });
    }
    this.logger.info(
      { accountId, agentId: agent.id, actionId: action.id, chatId, dealId },
      "agent handoff opened",
    );
    await this.notices.notify(accountId, action.id, "handoff");
    return {
      actionId: action.id,
      code: action.toJSON().code,
      duplicate: false,
    };
  }
}
