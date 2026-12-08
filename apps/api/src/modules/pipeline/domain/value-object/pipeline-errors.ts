import { ConflictError, NotFoundError } from "@shared/error";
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

/** A reason that is not a live one of the account. */
export const lostReasonNotFound = (): NotFoundError =>
  new NotFoundError(
    "Lost reason not found",
    undefined,
    ErrorCodes.LOST_REASON_NOT_FOUND,
  );
