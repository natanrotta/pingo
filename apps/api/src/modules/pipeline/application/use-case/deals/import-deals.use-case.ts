import type { WorkCapacity } from "@shared/provider/work-capacity";
import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import {
  type ImportDealsResultDTO,
  MAX_CONTACTS_PER_BATCH,
} from "@pingo/shared-types";
import {
  type ChangeOrigin,
  inBatch,
} from "@modules/activity/domain/value-object/actor";
import type { IContactsRepository } from "@modules/contacts/domain/repository/contacts-repository.interface";
import type { ImportDealsDTO } from "@modules/pipeline/application/dto/deal.dto";
import type { IDealHistory } from "@modules/pipeline/domain/provider/deal-history.interface";
import {
  dealCreatedEvent,
  stageNameOf,
} from "@modules/pipeline/application/service/deal-events";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { pipelineNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export type ImportDealsInput = ImportDealsDTO & {
  accountId: string;
  pipelineId: string;
  /** The author, and the surface: the dashboard's import says `import`. */
  origin: ChangeOrigin;
};

/** Contacts of the base into an origin, a new open deal each at the top of
 *  the stage: the ones picked, or the oldest `MAX_CONTACTS_PER_BATCH` a
 *  filter matches. One call, one transaction. The history gets one
 *  `deal.created` per deal. */
@injectable()
export class ImportDealsUseCase {
  constructor(
    @inject(DI_TOKENS.WorkCapacity) private readonly capacity: WorkCapacity,
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.ContactsRepository)
    private readonly contacts: IContactsRepository,
    @inject(DI_TOKENS.PipelinesRepository)
    private readonly pipelines: IPipelinesRepository,
    @inject(DI_TOKENS.PipelineStagesRepository)
    private readonly stages: IPipelineStagesRepository,
    @inject(DI_TOKENS.DealHistory)
    private readonly history: IDealHistory,
  ) {}

  async execute(input: ImportDealsInput): Promise<ImportDealsResultDTO> {
    return this.capacity.run(input.accountId, "imports", () =>
      this.perform(input),
    );
  }

  private async perform(
    input: ImportDealsInput,
  ): Promise<ImportDealsResultDTO> {
    const { accountId, pipelineId, stageId, origin } = input;
    const contactIds =
      "contactIds" in input
        ? input.contactIds
        : (
            await this.contacts.findAudience(
              accountId,
              {
                search: input.filter.search || undefined,
                tagIds: input.filter.tagIds?.length
                  ? input.filter.tagIds
                  : undefined,
                tagMatch: input.filter.tagMatch,
              },
              MAX_CONTACTS_PER_BATCH,
            )
          ).map(({ id }) => id);
    // The names of the moment, read before the write.
    const [pipeline, stages] = await Promise.all([
      this.pipelines.findById(accountId, pipelineId),
      this.stages.listByPipeline(accountId, pipelineId),
    ]);
    return this.history.atomic(async () => {
      const created = await this.deals.importMany(
        accountId,
        pipelineId,
        stageId,
        contactIds,
      );
      if (created === null || !pipeline) throw pipelineNotFound();
      const place = {
        pipelineId,
        pipelineName: pipeline.name,
        stageId,
        stageName: stageNameOf(stages, stageId),
      };
      const now = new Date();
      const batch = inBatch(origin, created.length);
      await this.history.record(
        created.map((deal) =>
          dealCreatedEvent(
            accountId,
            { ...deal, pipelineId, assignee: null },
            place,
            batch,
            now,
          ),
        ),
      );
      return { created: created.length };
    });
  }
}
