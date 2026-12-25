import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

export const pipelineGroupNameTaken = (): ConflictError =>
  new ConflictError(
    "A group already has this name",
    undefined,
    ErrorCodes.PIPELINE_GROUP_NAME_TAKEN,
  );

export const pipelineGroupDefault = (): ConflictError =>
  new ConflictError(
    "The default group is never deleted",
    undefined,
    ErrorCodes.PIPELINE_GROUP_DEFAULT,
  );

export const pipelineNameTaken = (): ConflictError =>
  new ConflictError(
    "A pipeline already has this name",
    undefined,
    ErrorCodes.PIPELINE_NAME_TAKEN,
  );

export const pipelineStageFixed = (): ConflictError =>
  new ConflictError(
    "Base and Concluído are fixed",
    undefined,
    ErrorCodes.PIPELINE_STAGE_FIXED,
  );

export const dealStatusStageMismatch = (): ConflictError =>
  new ConflictError(
    "Only won and lost deals are in Concluído",
    undefined,
    ErrorCodes.DEAL_STATUS_STAGE_MISMATCH,
  );

/** A deal is only made for a live contact of the account. */
export const dealContactNotFound = (): NotFoundError =>
  new NotFoundError(
    "Contact not found",
    undefined,
    ErrorCodes.CONTACT_NOT_FOUND,
  );

export const pipelineGroupNotFound = (): NotFoundError =>
  new NotFoundError(
    "Group not found",
    undefined,
    ErrorCodes.PIPELINE_GROUP_NOT_FOUND,
  );

export const pipelineStageNotFound = (): NotFoundError =>
  new NotFoundError(
    "Stage not found",
    undefined,
    ErrorCodes.PIPELINE_STAGE_NOT_FOUND,
  );

export const pipelineNotFound = (): NotFoundError =>
  new NotFoundError(
    "Origin not found",
    undefined,
    ErrorCodes.PIPELINE_NOT_FOUND,
  );

/** A deal is only given to a live user of the account. */
export const assigneeUserNotFound = (): NotFoundError =>
  new NotFoundError("User not found", undefined, ErrorCodes.USER_NOT_FOUND);

export const dealNotFound = (): NotFoundError =>
  new NotFoundError("Deal not found", undefined, ErrorCodes.DEAL_NOT_FOUND);

/** What an agent hears when it writes in a deal that is not its own. */
export const dealOfSomeoneElse = (): ForbiddenError =>
  new ForbiddenError(
    "This deal is with someone else",
    undefined,
    ErrorCodes.AGENT_NOT_ASSIGNEE,
  );

export const dealOfNobody = (): ForbiddenError =>
  new ForbiddenError(
    "This deal is with nobody: take it with deals_claim first",
    undefined,
    ErrorCodes.AGENT_NOT_ASSIGNEE,
  );

/** Chosen for a webhook's leads, but off or not of the account. */
export const leadAssigneeUnavailable = (
  type: "user" | "agent",
): NotFoundError =>
  new NotFoundError(
    "This assignee is not available",
    undefined,
    type === "user" ? ErrorCodes.USER_NOT_FOUND : ErrorCodes.AGENT_NOT_FOUND,
  );

/** A reason that is not a live one of the account. */
export const lostReasonNotFound = (): NotFoundError =>
  new NotFoundError(
    "Lost reason not found",
    undefined,
    ErrorCodes.LOST_REASON_NOT_FOUND,
  );

/** No webhook of the account has this id; on the public URL, none at all. */
export const pipelineWebhookNotFound = (): NotFoundError =>
  new NotFoundError(
    "Webhook not found",
    undefined,
    ErrorCodes.PIPELINE_WEBHOOK_NOT_FOUND,
  );

export const pipelineWebhookPaused = (): ConflictError =>
  new ConflictError(
    "The webhook is paused",
    undefined,
    ErrorCodes.PIPELINE_WEBHOOK_PAUSED,
  );

/** The same answer for a missing token and a wrong one. */
export const pipelineWebhookTokenInvalid = (): UnauthorizedError =>
  new UnauthorizedError(
    "Missing or invalid webhook token",
    undefined,
    ErrorCodes.PIPELINE_WEBHOOK_TOKEN_INVALID,
  );

export const pipelineWebhookPayloadInvalid = (): ValidationError =>
  new ValidationError(
    "The body must be a JSON object",
    undefined,
    ErrorCodes.PIPELINE_WEBHOOK_PAYLOAD_INVALID,
  );

export const pipelineWebhookContactUnreachable = (): ValidationError =>
  new ValidationError(
    "The submission has neither a valid phone nor an e-mail",
    undefined,
    ErrorCodes.PIPELINE_WEBHOOK_CONTACT_UNREACHABLE,
  );

export const pipelineWebhookInvalidMapping = (): ValidationError =>
  new ValidationError(
    "Map the phone or the e-mail, each field at most once, of at most 5 templates per record",
    undefined,
    ErrorCodes.PIPELINE_WEBHOOK_INVALID_MAPPING,
  );

export const pipelineWebhookLimit = (): ConflictError =>
  new ConflictError(
    "The pipeline has the most webhooks it can",
    undefined,
    ErrorCodes.PIPELINE_WEBHOOK_LIMIT,
  );
