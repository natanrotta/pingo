import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

export const accountWebhookNotFound = (): NotFoundError =>
  new NotFoundError(
    "Webhook not found",
    undefined,
    ErrorCodes.ACCOUNT_WEBHOOK_NOT_FOUND,
  );

/** A webhook only names pipelines of its own account. One it already names
 *  (`saved`) may have been deleted since: that does not stop a change. */
export async function assertAccountPipelines(
  pipelines: IPipelinesRepository,
  accountId: string,
  chosen: readonly string[],
  saved: readonly string[] = [],
): Promise<void> {
  const ids = chosen.filter((id) => !saved.includes(id));
  if (ids.length === 0) return;
  const known = new Set(
    (await pipelines.listSummaries(accountId)).map(
      ({ pipeline }) => pipeline.id,
    ),
  );
  if (ids.every((id) => known.has(id))) return;
  throw new NotFoundError(
    "Pipeline not found",
    undefined,
    ErrorCodes.PIPELINE_NOT_FOUND,
  );
}
