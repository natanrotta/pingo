import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { ActionDecidedNotifier } from "@modules/ai-actions/application/service/action-decided-notifier";
import { ActionNoticeService } from "@modules/ai-actions/application/service/action-notice.service";
import { ActionRunQueue } from "@modules/ai-actions/application/service/action-run-queue";
import type {
  AiActionRef,
  AiActionTransition,
  IAiActionsRepository,
} from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import type { AiActionStatus } from "@pingo/shared-types";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** Actions looked at by one sweep; the rest waits a minute. */
const LIMIT = 500;
/** What was approved starts in a moment: past this, its job was lost. */
const ASK_AGAIN_MS = 60 * 1000;
/** Longer than any run: the queue gives up on a job after 5 minutes. */
export const INTERRUPTED_MS = 10 * 60 * 1000;

/** A decision is told right after it: past this, its job was lost. */
const UNTOLD_MS = 60 * 1000;
/** Older than this, it is not news any more: `actions_get` says it. */
const TELL_WITHIN_MS = 60 * 60 * 1000;

/** What only time changes in the actions: a request nobody answered, one
 *  approved whose run was lost, and one whose run ended midway. That one is
 *  not run again: nobody knows whether it was done, and a person says so. And
 *  the ones that ended and whose agent was not told. */
@injectable()
export class SweepAiActionsUseCase {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(ActionRunQueue)
    private readonly runs: ActionRunQueue,
    @inject(ActionDecidedNotifier)
    private readonly notifier: ActionDecidedNotifier,
    @inject(ActionNoticeService)
    private readonly notices: ActionNoticeService,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(now = new Date()): Promise<void> {
    const { expired, notRun, interrupted, ran } =
      await this.actions.listStalledInternal(
        now,
        { askAgainMs: ASK_AGAIN_MS, interruptedMs: INTERRUPTED_MS },
        LIMIT,
      );
    await this.move(
      expired,
      ["pending"],
      { status: "expired", event: { type: "expired" } },
      ({ accountId, id }) => this.notifier.notify(accountId, id),
    );
    await this.each(notRun, (action) => this.runs.ask(action));
    await this.move(
      interrupted,
      ["approved", "executing"],
      { status: "unconfirmed", event: { type: "interrupted" } },
      ({ accountId, id }) => this.notices.notify(accountId, id, "failure"),
    );
    await this.move(ran, ["approved"], { status: "executed" }, (action) =>
      this.notifier.notify(action.accountId, action.id),
    );
    const untold = await this.actions.listUntoldInternal(
      new Date(now.getTime() - TELL_WITHIN_MS),
      new Date(now.getTime() - UNTOLD_MS),
      LIMIT,
    );
    await this.each(untold, ({ accountId, id }) =>
      this.notifier.notify(accountId, id),
    );
    if (interrupted.length > 0) {
      this.logger.warn(
        { actionIds: interrupted.map(({ id }) => id) },
        "ai actions stopped midway",
      );
    }
  }

  /** Only the ones still there: a person or a run may have been faster. */
  private async move(
    actions: AiActionRef[],
    from: AiActionStatus[],
    change: AiActionTransition,
    tell: (action: AiActionRef) => Promise<void>,
  ): Promise<void> {
    await this.each(actions, async (action) => {
      const { accountId, id } = action;
      if (await this.actions.transition(accountId, id, from, change)) {
        await tell(action);
      }
    });
  }

  /** One that fails waits for the next sweep, and holds back no other. */
  private async each(
    actions: AiActionRef[],
    act: (action: AiActionRef) => Promise<void>,
  ): Promise<void> {
    for (const action of actions) {
      try {
        await act(action);
      } catch (error) {
        this.logger.error(
          { err: error, accountId: action.accountId, actionId: action.id },
          "ai action not swept",
        );
      }
    }
  }
}
