import type { DealStatus } from "@pingo/shared-types";
import type { ILostReasonsRepository } from "@modules/pipeline/domain/repository/lost-reasons-repository.interface";
import { lostReasonNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

/** The label a deal keeps of the reason picked: only when lost, and only a
 *  live reason of the account (else `lostReasonNotFound`). Null when there is
 *  none to keep. */
export const lostReasonLabel = async (
  reasons: ILostReasonsRepository,
  accountId: string,
  status: DealStatus,
  lostReasonId: string | undefined,
): Promise<string | null> => {
  if (status !== "LOST" || !lostReasonId) return null;
  const reason = await reasons.findById(accountId, lostReasonId);
  if (!reason) throw lostReasonNotFound();
  return reason.label;
};
