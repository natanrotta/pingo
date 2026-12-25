import { CloseHandoffsUseCase } from "@modules/ai-actions/application/use-case/actions";
import { inject, injectable } from "tsyringe";
import type { AssigneeDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import type {
  AssigneeTarget,
  ChangeOrigin,
} from "@modules/activity/domain/value-object/actor";
import {
  type ChatAssignee,
  toAssigneeDTO,
} from "@modules/conversations/domain/entity/chat.entity";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";
import { ForbiddenError, NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export interface AssignChatInput {
  accountId: string;
  chatId: string;
  /** `null` leaves the chat with nobody. */
  assignee: AssigneeTarget;
  /** Who asks, and through which surface. */
  origin: ChangeOrigin;
}

const chatNotFound = (): NotFoundError =>
  new NotFoundError("Chat not found", undefined, ErrorCodes.CHAT_NOT_FOUND);

const isSame = (
  current: ChatAssignee | null,
  target: AssigneeTarget,
): boolean =>
  current === null || target === null
    ? current === target
    : current.type === target.type &&
      current.id === (target.type === "user" ? target.userId : target.agentId);

/**
 * Says who answers a chat, a group included: the account's user, an agent, or
 * nobody. An agent must exist and be on. Asking for who it is already with
 * writes nothing. The open inbox learns of a change by `chat.updated`, told by
 * the repository's write.
 */
@injectable()
export class AssignChatUseCase {
  constructor(
    @inject(DI_TOKENS.ConversationsRepository)
    private readonly conversations: IConversationsRepository,
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
    @inject(CloseHandoffsUseCase)
    private readonly handoffs: CloseHandoffsUseCase,
  ) {}

  async execute(input: AssignChatInput): Promise<AssigneeDTO | null> {
    const { accountId, chatId, assignee, origin } = input;
    const current = await this.read(accountId, chatId);
    if (!current) throw chatNotFound();
    if (isSame(current.assignee, assignee)) {
      return toAssigneeDTO(current.assignee);
    }
    if (assignee?.type === "agent") {
      await this.assertUsable(accountId, assignee.agentId);
    }

    const result = await this.conversations.setAssignee(
      accountId,
      chatId,
      assignee,
      origin,
    );
    if (result === "chat_not_found") throw chatNotFound();
    if (result === "assignee_not_found") {
      throw new NotFoundError(
        "User not found",
        undefined,
        ErrorCodes.USER_NOT_FOUND,
      );
    }
    this.logger.info(
      {
        accountId,
        chatId,
        assignee: assignee?.type ?? null,
        actor: origin.actor?.type ?? null,
        source: origin.source,
      },
      "chat assigned",
    );
    // The user took it: a handoff that waited for this chat is answered.
    if (assignee?.type === "user") {
      await this.handoffs.execute({
        accountId,
        target: { chatId },
        userId: assignee.userId,
      });
    }
    // Read again: the name shown is the one the row now points to.
    const saved = await this.read(accountId, chatId);
    if (!saved) throw chatNotFound();
    return toAssigneeDTO(saved.assignee);
  }

  private async read(
    accountId: string,
    chatId: string,
  ): Promise<{ assignee: ChatAssignee | null } | null> {
    const [preview] = await this.conversations.findChatPreviews(accountId, [
      chatId,
    ]);
    return preview ?? null;
  }

  private async assertUsable(
    accountId: string,
    agentId: string,
  ): Promise<void> {
    const agent = await this.agents.findById(accountId, agentId);
    if (!agent || agent.isDeleted) {
      throw new NotFoundError(
        "Agent not found",
        undefined,
        ErrorCodes.AGENT_NOT_FOUND,
      );
    }
    if (!agent.active) {
      throw new ForbiddenError(
        "The agent is turned off",
        undefined,
        ErrorCodes.AGENT_INACTIVE,
      );
    }
  }
}
