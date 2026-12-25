import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import {
  type ChangeOrigin,
  inBatch,
  SYSTEM_ORIGIN,
} from "@modules/activity/domain/value-object/actor";
import { dealStalledEvent } from "@modules/pipeline/application/service/deal-events";
import type { IDealHistory } from "@modules/pipeline/domain/provider/deal-history.interface";
import type {
  IDealsRepository,
  StalledDeal,
} from "@modules/pipeline/domain/repository/deals-repository.interface";

/** Deals told in one transaction. */
export const STALLED_PAGE = 500;
/** More than these of a pipeline at once are told as one mass operation: the
 *  days turned on in a pipeline full of old deals wake an agent once, not
 *  once for each. */
export const STALLED_ALONE_MAX = 10;
/** The rest waits for the next hour. */
const MAX_PAGES = 20;

const byPipeline = (late: StalledDeal[]): StalledDeal[][] => {
  const groups = new Map<string, StalledDeal[]>();
  for (const item of late) {
    const group = groups.get(item.deal.pipelineId);
    if (group) group.push(item);
    else groups.set(item.deal.pipelineId, [item]);
  }
  return [...groups.values()];
};

/**
 * Tells of the open deals that stayed in a stage for the days their pipeline
 * says (`deal.stalled`), once per stay: moved or reopened, a deal may be told
 * again.
 */
@injectable()
export class AnnounceStalledDealsUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.DealHistory)
    private readonly history: IDealHistory,
  ) {}

  async execute(now = new Date()): Promise<{ told: number }> {
    let told = 0;
    // A pipeline that goes on in the next page is one mass operation.
    const batches = new Map<string, ChangeOrigin>();
    for (let page = 0; page < MAX_PAGES; page++) {
      const count = await this.history.atomic(async () => {
        const late = await this.deals.markStalledInternal(now, STALLED_PAGE);
        const goesOn =
          late.length === STALLED_PAGE ? late.at(-1)?.deal.pipelineId : null;
        for (const group of byPipeline(late)) {
          const pipelineId = group[0]!.deal.pipelineId;
          if (group.length > STALLED_ALONE_MAX || pipelineId === goesOn) {
            batches.set(
              pipelineId,
              batches.get(pipelineId) ?? inBatch(SYSTEM_ORIGIN),
            );
          }
          const origin = batches.get(pipelineId) ?? SYSTEM_ORIGIN;
          await this.history.record(
            group.map((item) => dealStalledEvent(item, origin, now)),
          );
        }
        return late.length;
      });
      told += count;
      if (count < STALLED_PAGE) break;
    }
    return { told };
  }
}
