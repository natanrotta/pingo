import type { Deal, DealState } from "../entity/deal.entity";
import type { PipelineStage } from "../entity/pipeline-stage.entity";

export interface CreateDealData {
  /** The stage it starts in, never Concluído (`Deal.assertOpensIn`); the
   *  pipeline is the stage's. */
  stage: PipelineStage;
  contactId: string;
  position: string;
  /** Tags of the account; the caller checks they are. */
  tagIds: string[];
}

/** Deals of live contacts only: a contact deleted for good takes its deals
 *  with it (trigger `contact_deals`). */
export interface IDealsRepository {
  findById(accountId: string, id: string): Promise<Deal | null>;
  /** In manual order: by position, byte by byte. */
  listByStage(accountId: string, stageId: string): Promise<Deal[]>;
  /** OPEN, in a stage that is not Concluído, for a live contact (else
   *  `CONTACT_NOT_FOUND`): the contact is locked until the deal commits, so
   *  deleting or merging it at the same time waits and takes the deal too. */
  create(accountId: string, data: CreateDealData): Promise<Deal>;
  /** What a move, a close or a reopen changed; null when it is gone. */
  saveState(
    accountId: string,
    id: string,
    state: DealState,
  ): Promise<Deal | null>;
  delete(accountId: string, id: string): Promise<boolean>;
}
