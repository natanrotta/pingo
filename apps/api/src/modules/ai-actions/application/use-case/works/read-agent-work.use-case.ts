import { inject, injectable } from "tsyringe";
import type {
  AgentAttemptsDTO,
  AgentExecutionsDTO,
  AgentWorkEventsDTO,
  PlatformFeature,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAccountEventFeedRepository } from "@modules/activity/domain/repository/account-event-feed-repository.interface";
import { toEventMessage } from "@modules/activity/domain/value-object/event-message";
import type {
  AgentQueueRef,
  IAgentWorksRepository,
} from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import { decodeCursor, encodeCursor } from "@shared/util/page-cursor";
import { agentWorkNotFound } from "./agent-work-errors";

interface WorkPage extends AgentQueueRef {
  workId: string;
  limit: number;
}

@injectable()
export class ReadAgentWorkUseCase {
  constructor(
    @inject(DI_TOKENS.AgentWorksRepository)
    private readonly works: IAgentWorksRepository,
    @inject(DI_TOKENS.AccountEventFeedRepository)
    private readonly feed: IAccountEventFeedRepository,
  ) {}

  async events(
    input: WorkPage & { after: number; modules?: readonly PlatformFeature[] },
  ): Promise<AgentWorkEventsDTO> {
    const page = await this.works.eventPage(
      input,
      input.workId,
      input.after,
      input.limit,
      input.modules,
    );
    if (!page) throw agentWorkNotFound();
    const rows = await this.feed.findByIds(input.accountId, page.ids);
    return {
      events: rows.map((e) => toEventMessage(e, e.seq)),
      nextAfter: page.nextAfter,
      incomplete: page.incomplete || rows.length !== page.ids.length,
    };
  }

  async executions(
    input: WorkPage & { cursor?: string | undefined },
  ): Promise<AgentExecutionsDTO> {
    const rows = await this.works.executions(
      input,
      input.workId,
      input.limit + 1,
      input.cursor ? decodeCursor(input.cursor) : undefined,
    );
    if (!rows) throw agentWorkNotFound();
    const items = rows.slice(0, input.limit);
    const last = items.at(-1);
    return {
      items,
      nextCursor:
        rows.length > input.limit && last
          ? encodeCursor({ at: new Date(last.createdAt), id: last.id })
          : null,
    };
  }

  async attempts(
    input: WorkPage & { cursor?: string | undefined },
  ): Promise<AgentAttemptsDTO> {
    const rows = await this.works.attempts(
      input,
      input.workId,
      input.limit + 1,
      input.cursor ? decodeCursor(input.cursor) : undefined,
    );
    if (!rows) throw agentWorkNotFound();
    const items = rows.slice(0, input.limit);
    const last = items.at(-1);
    return {
      items,
      nextCursor:
        rows.length > input.limit && last
          ? encodeCursor({ at: new Date(last.startedAt), id: last.id })
          : null,
    };
  }
}
