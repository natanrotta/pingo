import { ErrorCodes } from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";

/** The key (namespace `pipeline`) of a refusal a modal says beside the name;
 *  `null` for any other error, which is said in a toast. */
export function pipelineErrorKey(error: unknown): string | null {
  if (!(error instanceof AppError)) return null;
  if (error.code === ErrorCodes.PIPELINE_GROUP_NAME_TAKEN) return "errors.groupNameTaken";
  if (error.code === ErrorCodes.PIPELINE_NAME_TAKEN) return "errors.originNameTaken";
  return null;
}
