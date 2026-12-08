import { inject, injectable } from "tsyringe";
import type { AiActionListDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ListAiActionsDTO } from "@modules/ai-actions/application/dto/ai-action.dto";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import { decodeCursor, encodeCursor } from "@shared/util/page-cursor";

export interface ListAiActionsInput extends ListAiActionsDTO {
  accountId: string;
}

/** Pendentes (what waits for the user) or Histórico (the rest), newest first. */
@injectable()
export class ListAiActionsUseCase {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
  ) {}

  async execute({
    accountId,
    tab,
    cursor,
    from,
    to,
    ...filter
  }: ListAiActionsInput): Promise<AiActionListDTO> {
    const position = cursor ? decodeCursor(cursor) : undefined;
    const { items, hasMore } = await this.actions.list(accountId, {
      ...filter,
      open: tab === "pending",
      ...(from && { from: new Date(from) }),
      ...(to && { until: new Date(to) }),
      ...(position && {
        cursor: { createdAt: position.at, id: position.id },
      }),
    });
    const rows = items.map((action) => action.toJSON());
    const last = items.at(-1);
    return {
      items: rows,
      nextCursor:
        hasMore && last
          ? encodeCursor({ at: last.createdAt, id: last.id })
          : null,
    };
  }
}
