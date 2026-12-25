import { inject, injectable } from "tsyringe";
import type { AiActionDetailDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { ActionDecidedNotifier } from "@modules/ai-actions/application/service/action-decided-notifier";
import { ActionRunQueue } from "@modules/ai-actions/application/service/action-run-queue";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { readActionDetail } from "./ai-action-detail";
import { aiActionNotFound, aiActionNotPending } from "./ai-action-errors";

export interface ResolveInterruptedActionInput {
  accountId: string;
  userId: string;
  actionId: string;
  /** What the person saw: it was done, or it has to run again. */
  answer: "done" | "again";
}

/** An action that stopped midway: only a person can tell whether it was done.
 *  An ADMIN's to say, as the yes was. */
@injectable()
export class ResolveInterruptedActionUseCase {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(ActionRunQueue)
    private readonly runs: ActionRunQueue,
    @inject(ActionDecidedNotifier)
    private readonly notifier: ActionDecidedNotifier,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute({
    accountId,
    userId,
    actionId,
    answer,
  }: ResolveInterruptedActionInput): Promise<AiActionDetailDTO> {
    if (!(await this.actions.findById(accountId, actionId))) {
      throw aiActionNotFound();
    }
    const isDone = answer === "done";
    const resolved = await this.actions.transition(
      accountId,
      actionId,
      ["unconfirmed"],
      {
        asAdmin: userId,
        ...(isDone
          ? { status: "executed" }
          : { status: "approved", runAt: new Date() }),
        event: { type: isDone ? "confirmed" : "retried", detail: { userId } },
      },
    );
    if (!resolved) throw aiActionNotPending();
    this.logger.info(
      { accountId, userId, actionId, answer },
      "interrupted ai action resolved",
    );
    if (isDone) await this.notifier.notify(accountId, actionId);
    else await this.runs.ask({ accountId, id: actionId });
    return readActionDetail(this.actions, accountId, actionId);
  }
}
