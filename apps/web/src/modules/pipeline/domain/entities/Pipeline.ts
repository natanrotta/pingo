/**
 * The pipelines (origins) of the account, their groups and stages. The wire
 * contract is declared once in `@pingo/shared-types`.
 */
import type {
  AccountHistoryDTO,
  AssigneeDTO,
  AssigneeFilter,
  LostReasonDTO,
  SetAssigneeRequestDTO,
  CreateDealRequestDTO,
  CreatePipelineGroupRequestDTO,
  CreatePipelineRequestDTO,
  DealCardDTO,
  DealFilterDTO,
  DealNoteDTO,
  DealPageDTO,
  ImportDealsRequestDTO,
  ImportDealsResultDTO,
  ListDealsRequestDTO,
  PipelineBoardDTO,
  PipelineDetailDTO,
  PipelineDTO,
  PipelineGroupDTO,
  PipelineGroupWithPipelinesDTO,
  PipelineStageDTO,
  PipelineStageWithCountDTO,
  PipelineSummaryDTO,
  SavePipelineStagesRequestDTO,
  SaveStageInputDTO,
  MoveDealRequestDTO,
  UpdateDealRequestDTO,
  UpdateDealStatusRequestDTO,
  UpdatePipelineGroupRequestDTO,
  UpdatePipelineRequestDTO,
  PipelineWebhookDTO,
  PipelineWebhookFieldMapDTO,
  PipelineWebhookTestResultDTO,
  SavePipelineWebhookRequestDTO,
  SetPipelineWebhookAssigneeRequestDTO,
} from "@pingo/shared-types";

export type {
  PipelineWebhookField,
  PipelineWebhookMode,
  DealSort,
  DealStatus,
  PipelineEmoji,
  PipelineStageKind,
  TagColor,
  TagDTO as DealTag,
} from "@pingo/shared-types";

export type PipelineGroup = PipelineGroupDTO;
/** A group with its origins, as the selector shows it. */
export type PipelineGroupWithPipelines = PipelineGroupWithPipelinesDTO;
export type Pipeline = PipelineDTO;
export type PipelineSummary = PipelineSummaryDTO;
/** Whom an inbound webhook gives its leads to: an agent, a member or nobody. */
export type WebhookAssigneeTarget =
  SetPipelineWebhookAssigneeRequestDTO["assignee"];
export type PipelineDetail = PipelineDetailDTO;
export type PipelineStage = PipelineStageDTO;
/** A stage on the board or in the editor, with how many deals it holds. */
export type PipelineStageWithCount = PipelineStageWithCountDTO;
export type SaveStageInput = SaveStageInputDTO;
export type SavePipelineStagesInput = SavePipelineStagesRequestDTO;
export type CreatePipelineGroupInput = CreatePipelineGroupRequestDTO;
export type UpdatePipelineGroupInput = UpdatePipelineGroupRequestDTO;
export type CreatePipelineInput = CreatePipelineRequestDTO;
export type UpdatePipelineInput = UpdatePipelineRequestDTO;
/** A deal on the board and in the drawer, with its contact and tags. */
export type DealCard = DealCardDTO;
/** The board's filter: the same for every column and for the counts. */
export type DealFilter = DealFilterDTO;
export type DealPage = DealPageDTO;
export type ListDealsInput = ListDealsRequestDTO;
/** How many deals match, per stage and per status. */
export type PipelineBoard = PipelineBoardDTO;
export type CreateDealInput = CreateDealRequestDTO;
export type UpdateDealStatusInput = UpdateDealStatusRequestDTO;
export type UpdateDealInput = UpdateDealRequestDTO;
export type LostReason = LostReasonDTO;
export type MoveDealInput = MoveDealRequestDTO;
export type ImportDealsInput = ImportDealsRequestDTO;
export type ImportDealsResult = ImportDealsResultDTO;
/** Who a deal is with: the account's user or an agent. */
export type DealAssignee = AssigneeDTO;
/** Who a deal is handed to: the user of the session, an agent, or nobody
 *  (`null`). */
export type DealAssigneeTarget = SetAssigneeRequestDTO["assignee"];
/** The board's filter by assignee: the user's, nobody's, or one agent's. */
export type DealAssigneeFilter = AssigneeFilter;
/** What somebody wrote about a deal. */
export type DealNote = DealNoteDTO;
/** What happened to a deal. */
export type DealHistory = AccountHistoryDTO;
/** An inbound webhook of an origin: each JSON sent to its URL makes a
 *  contact, or a contact and a deal. */
export type PipelineWebhook = PipelineWebhookDTO;
/** One line of a webhook's mapping: a JSON key and the field it fills. */
export type PipelineWebhookFieldMap = PipelineWebhookFieldMapDTO;
/** The whole webhook, as it is created or saved. */
export type SavePipelineWebhookInput = SavePipelineWebhookRequestDTO;
/** What a submission would make, simulated: nothing is created. */
export type PipelineWebhookTestResult = PipelineWebhookTestResultDTO;
