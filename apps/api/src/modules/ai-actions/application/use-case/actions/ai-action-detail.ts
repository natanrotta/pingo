import type { AiActionDetailDTO } from "@pingo/shared-types";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import { aiActionNotFound } from "./ai-action-errors";

/** The action as it is now: the answer to who has just changed it. */
export async function readActionDetail(
  actions: Pick<IAiActionsRepository, "findById" | "findEvents">,
  accountId: string,
  actionId: string,
): Promise<AiActionDetailDTO> {
  const [action, events] = await Promise.all([
    actions.findById(accountId, actionId),
    actions.findEvents(accountId, actionId),
  ]);
  if (!action) throw aiActionNotFound();
  return action.toDetailJSON(events);
}
