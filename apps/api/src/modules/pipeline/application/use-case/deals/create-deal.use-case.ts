import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { DealCardDTO } from "@pingo/shared-types";
import type {
  AssigneeTarget,
  ChangeOrigin,
} from "@modules/activity/domain/value-object/actor";
import { assertAccountTags } from "@modules/contacts/application/service/contact-input";
import { readNewRecordFields } from "@modules/custom-fields/application/service/new-record-fields";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import type { ITagsRepository } from "@modules/contacts/domain/repository/tags-repository.interface";
import type { CreateDealDTO } from "@modules/pipeline/application/dto/deal.dto";
import type { NewAccountEvent } from "@modules/activity/domain/entity/account-event.entity";
import type { IDealHistory } from "@modules/pipeline/domain/provider/deal-history.interface";
import { dealCardDTO } from "@modules/pipeline/application/service/deal-card";
import {
  dealAssignedEvent,
  dealClosedEvent,
  dealCreatedEvent,
  stageNameOf,
} from "@modules/pipeline/application/service/deal-events";
import { lostReasonLabel } from "@modules/pipeline/application/service/lost-reason-label";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { ILostReasonsRepository } from "@modules/pipeline/domain/repository/lost-reasons-repository.interface";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import {
  dealNotFound,
  pipelineNotFound,
} from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface CreateDealInput extends CreateDealDTO {
  accountId: string;
  pipelineId: string;
  origin: ChangeOrigin;
  /** Who it is with from the start; one not available leaves it with nobody. */
  assignee?: AssigneeTarget;
}

/** A contact into an origin (one more deal when it has some there already),
 *  with its value, at the top of the stage picked; won or lost, at
 *  the top of Concluído, reopening in that stage. A lost one keeps the label
 *  of the account's reason picked. The history gets `deal.created` in the
 *  stage picked, `deal.assigned` when it is born with somebody and, created closed, `deal.won` or `deal.lost` right after it. */
@injectable()
export class CreateDealUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.TagsRepository)
    private readonly tags: ITagsRepository,
    @inject(DI_TOKENS.LostReasonsRepository)
    private readonly reasons: ILostReasonsRepository,
    @inject(DI_TOKENS.PipelinesRepository)
    private readonly pipelines: IPipelinesRepository,
    @inject(DI_TOKENS.PipelineStagesRepository)
    private readonly stages: IPipelineStagesRepository,
    @inject(DI_TOKENS.DealHistory)
    private readonly history: IDealHistory,
    @inject(DI_TOKENS.CustomFieldTemplatesRepository)
    private readonly templates: ICustomFieldTemplatesRepository,
  ) {}

  async execute({
    accountId,
    pipelineId,
    origin,
    contactId,
    stageId,
    status,
    lostReasonId,
    tagIds,
    valueCents,
    customFields,
    assignee,
  }: CreateDealInput): Promise<DealCardDTO> {
    await assertAccountTags(this.tags, accountId, tagIds);
    const lostReason = await lostReasonLabel(
      this.reasons,
      accountId,
      status,
      lostReasonId,
    );
    const fields =
      customFields &&
      (await readNewRecordFields(this.templates, accountId, customFields));
    // The names of the moment, read before the write: nothing that can fail
    // comes between the deal and its history.
    const [pipeline, stages] = await Promise.all([
      this.pipelines.findById(accountId, pipelineId),
      this.stages.listByPipeline(accountId, pipelineId),
    ]);
    return this.history.atomic(async () => {
      const deal = await this.deals.create(accountId, {
        pipelineId,
        stageId,
        contactId,
        tagIds,
        valueCents,
        customFields: fields,
        assignee: assignee ?? null,
        close: status === "OPEN" ? undefined : { status, lostReason },
      });
      if (!deal || !pipeline) throw pipelineNotFound();

      const created = new Date();
      const events: NewAccountEvent[] = [
        dealCreatedEvent(
          accountId,
          deal,
          {
            pipelineId,
            pipelineName: pipeline.name,
            stageId,
            stageName: stageNameOf(stages, stageId),
          },
          origin,
          created,
        ),
      ];
      // A moment later each: the history sorts by time.
      const next = () => new Date(created.getTime() + events.length);
      if (deal.assignee) {
        events.push(dealAssignedEvent(accountId, deal, null, origin, next()));
      }
      if (deal.status !== "OPEN") {
        const closed = next();
        events.push(dealClosedEvent(accountId, deal, origin, closed));
      }
      await this.history.record(events);

      const card = await this.deals.findCard(accountId, deal.id);
      // Removed right after it was made: gone for the caller too.
      if (!card) throw dealNotFound();
      return dealCardDTO(card);
    });
  }
}
