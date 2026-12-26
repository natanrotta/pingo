import { ConflictError, NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

export const aiActionNotFound = (): NotFoundError =>
  new NotFoundError(
    "Action not found",
    undefined,
    ErrorCodes.AI_ACTION_NOT_FOUND,
  );

export const aiActionNotPending = (): ConflictError =>
  new ConflictError(
    "This action does not wait for anyone any more",
    undefined,
    ErrorCodes.AI_ACTION_NOT_PENDING,
  );

export const aiActionExpired = (): ConflictError =>
  new ConflictError(
    "Nobody answered this request in time, and it expired",
    undefined,
    ErrorCodes.AI_ACTION_EXPIRED,
  );
