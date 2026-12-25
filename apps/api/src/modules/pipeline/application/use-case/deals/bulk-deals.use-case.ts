import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import {
  type ChangeOrigin,
  inBatch,
} from "@modules/activity/domain/value-object/actor";
import { assertAccountTags } from "@modules/contacts/application/service/contact-input";
import type { ITagsRepository } from "@modules/contacts/domain/repository/tags-repository.interface";
import type { BulkDealsDTO } from "@modules/pipeline/application/dto/deal.dto";
import { dealTagsEvents } from "@modules/pipeline/application/service/deal-events";
import type { IDealHistory } from "@modules/pipeline/domain/provider/deal-history.interface";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";
import { runBulk } from "@shared/util/bulk";
import { DeleteDealUseCase } from "./delete-deal.use-case";
import { MoveDealUseCase } from "./move-deal.use-case";
import { UpdateDealStatusUseCase } from "./update-deal-status.use-case";

@injectable()
export class BulkDealsUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository) private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.TagsRepository) private readonly tags: ITagsRepository,
    @inject(MoveDealUseCase) private readonly move: MoveDealUseCase,
    @inject(UpdateDealStatusUseCase)
    private readonly updateStatus: UpdateDealStatusUseCase,
    @inject(DeleteDealUseCase) private readonly remove: DeleteDealUseCase,
    @inject(DI_TOKENS.DealHistory) private readonly history: IDealHistory,
  ) {}

  async execute(
    accountId: string,
    pipelineId: string,
    origin: ChangeOrigin,
    input: BulkDealsDTO,
  ) {
    if ("tagId" in input)
      await assertAccountTags(this.tags, accountId, [input.tagId]);
    const batch = inBatch(origin, input.ids.length);
    return runBulk(input.ids, async (id) => {
      const deal = await this.deals.findById(accountId, id);
      if (!deal || deal.pipelineId !== pipelineId) throw dealNotFound();
      const target = { accountId, id, origin: batch };
      switch (input.action) {
        case "tag":
        case "untag":
          await this.history.atomic(async () => {
            const change = await this.deals.changeTag(
              accountId,
              id,
              input.tagId,
              input.action,
            );
            if (!change) throw dealNotFound();
            await this.history.record(dealTagsEvents(accountId, change, batch));
          });
          break;
        case "move":
          if (deal.stageId !== input.stageId)
            await this.move.execute({ ...target, stageId: input.stageId });
          break;
        case "status":
          if (deal.status !== input.status)
            await this.updateStatus.execute({
              ...target,
              status: input.status,
              lostReasonId: input.lostReasonId,
            });
          break;
        case "delete":
          await this.remove.execute(target);
      }
    });
  }
}
