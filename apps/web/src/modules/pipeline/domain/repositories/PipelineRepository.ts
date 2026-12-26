import type { BulkOperationDTO, BulkDealActionDTO } from "@pingo/shared-types";
import type {
  AssigneeDTO,
  ContactDealPageDTO,
  ListLostReasonsQueryDTO,
  LostReasonDTO,
  LostReasonPageDTO,
} from "@pingo/shared-types";
import type {
  CreateDealInput,
  UpdateDealInput,
  CreatePipelineGroupInput,
  CreatePipelineInput,
  DealAssignee,
  DealAssigneeTarget,
  DealCard,
  DealFilter,
  DealHistory,
  DealNote,
  DealPage,
  ListDealsInput,
  Pipeline,
  PipelineBoard,
  PipelineDetail,
  PipelineGroup,
  PipelineGroupWithPipelines,
  SavePipelineStagesInput,
  ImportDealsInput,
  ImportDealsResult,
  MoveDealInput,
  UpdateDealStatusInput,
  UpdatePipelineGroupInput,
  UpdatePipelineInput,
  PipelineWebhook,
  PipelineWebhookTestResult,
  SavePipelineWebhookInput,
  WebhookAssigneeTarget,
} from "@/modules/pipeline/domain/entities/Pipeline";

export interface PipelineRepository {
  bulkDeals(
    pipelineId: string,
    input: BulkDealActionDTO,
    ids: string[],
  ): Promise<BulkOperationDTO>;

  /** Every group, the default first, each with its origins. */
  listGroups(signal?: AbortSignal): Promise<PipelineGroupWithPipelines[]>;
  createGroup(input: CreatePipelineGroupInput): Promise<PipelineGroup>;
  updateGroup(
    id: string,
    input: UpdatePipelineGroupInput,
  ): Promise<PipelineGroup>;
  /** Its origins move to the default group. */
  deleteGroup(id: string): Promise<void>;
  getPipeline(id: string, signal?: AbortSignal): Promise<PipelineDetail>;
  createPipeline(input: CreatePipelineInput): Promise<PipelineDetail>;
  updatePipeline(id: string, input: UpdatePipelineInput): Promise<Pipeline>;
  /** After how many days in a stage a deal is told as stalled; null tells
   *  nothing (ADMIN only). */
  setStalledDays(id: string, days: number | null): Promise<Pipeline>;
  /** Every stage between Base and Concluído, in order; a deleted stage's
   *  deals go to Base. */
  savePipelineStages(
    id: string,
    input: SavePipelineStagesInput,
  ): Promise<PipelineDetail>;
  /** For good, with its stages and deals. */
  deletePipeline(id: string): Promise<void>;
  /** How many deals match the filter, per stage and per status. */
  getBoard(
    pipelineId: string,
    filter: DealFilter,
    signal?: AbortSignal,
  ): Promise<PipelineBoard>;
  /** One page of one column. */
  listDeals(
    pipelineId: string,
    input: ListDealsInput,
    signal?: AbortSignal,
  ): Promise<DealPage>;
  /** At the top of the stage; won or lost, at the top of Concluído. */
  createDeal(pipelineId: string, input: CreateDealInput): Promise<DealCard>;
  getDeal(id: string, signal?: AbortSignal): Promise<DealCard>;
  updateDealStatus(id: string, input: UpdateDealStatusInput): Promise<DealCard>;
  /** Dropped in a stage between the cards seen there; the server places it. */
  moveDeal(id: string, input: MoveDealInput): Promise<DealCard>;
  /** Contacts of the base into the origin, picked or by a filter. */
  importDeals(
    pipelineId: string,
    input: ImportDealsInput,
  ): Promise<ImportDealsResult>;
  /** The deal's own tags, all of them. */
  setDealTags(id: string, tagIds: string[]): Promise<DealCard>;
  /** Set or clear the deal's value. */
  updateDeal(id: string, input: UpdateDealInput): Promise<DealCard>;
  /** Hands the deal over; answers who it is with now (`null`: nobody). */
  setDealAssignee(
    id: string,
    assignee: DealAssigneeTarget,
  ): Promise<DealAssignee | null>;
  /** A contact's deals in every origin, the newest first. */
  listContactDeals(
    contactId: string,
    signal?: AbortSignal,
    cursor?: string,
  ): Promise<ContactDealPageDTO>;
  /** What happened to the deal, the newest first. */
  getDealHistory(id: string, signal?: AbortSignal): Promise<DealHistory>;
  /** Writes in the deal, as the user of the session. */
  addDealNote(id: string, text: string): Promise<DealNote>;
  /** Out of the origin; the contact stays. */
  deleteDeal(id: string): Promise<void>;
  /** The account's lost reasons by label, a page at a time. */
  listLostReasons(
    query: ListLostReasonsQueryDTO,
    signal?: AbortSignal,
  ): Promise<LostReasonPageDTO>;
  /** A new reason; the one with the same label when there is one. */
  createLostReason(label: string): Promise<LostReasonDTO>;
  /** The origin's inbound webhooks. */
  listWebhooks(
    pipelineId: string,
    signal?: AbortSignal,
  ): Promise<PipelineWebhook[]>;
  createWebhook(
    pipelineId: string,
    input: SavePipelineWebhookInput,
  ): Promise<PipelineWebhook>;
  /** The whole webhook; `pipelineId` moves it to another origin. */
  updateWebhook(
    id: string,
    input: SavePipelineWebhookInput,
  ): Promise<PipelineWebhook>;
  /** Paused, a webhook refuses what is sent to it. */
  setWebhookActive(id: string, isActive: boolean): Promise<PipelineWebhook>;
  /** Who gets the deal of each lead (ADMIN only). */
  setWebhookAssignee(
    id: string,
    assignee: WebhookAssigneeTarget,
  ): Promise<PipelineWebhook>;
  /** Whom a webhook can give its leads to (ADMIN only). */
  listWebhookAssignees(signal?: AbortSignal): Promise<AssigneeDTO[]>;
  deleteWebhook(id: string): Promise<void>;
  /** What this JSON would make, without making anything. */
  testWebhook(
    id: string,
    payload: Record<string, unknown>,
  ): Promise<PipelineWebhookTestResult>;
}
