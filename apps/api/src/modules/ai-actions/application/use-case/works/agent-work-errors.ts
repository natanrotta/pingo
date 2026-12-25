import { ConflictError, NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

export const agentWorkNotFound = (): NotFoundError =>
  new NotFoundError(
    "Work not found",
    undefined,
    ErrorCodes.AGENT_WORK_NOT_FOUND,
  );

export const agentQueuePaused = (): ConflictError =>
  new ConflictError(
    "The queue of the agent is paused",
    undefined,
    ErrorCodes.AGENT_QUEUE_PAUSED,
  );

export const agentWorkNotGiven = (): ConflictError =>
  new ConflictError(
    "The agent was not given this work",
    undefined,
    ErrorCodes.AGENT_WORK_NOT_GIVEN,
  );
