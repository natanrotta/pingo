import { z } from "zod";
import {
  MAX_BULK_SELECTION,
  MAX_BULK_RECORDS,
  type BulkResultDTO,
} from "@pingo/shared-types";
import { AppError } from "@shared/error";

export const selectionIds = z
  .array(z.string().uuid())
  .min(1)
  .max(MAX_BULK_SELECTION)
  .transform((ids) => [...new Set(ids)]);
export const bulkIds = z
  .array(z.string().uuid())
  .min(1)
  .max(MAX_BULK_RECORDS)
  .transform((ids) => [...new Set(ids)]);

/** Keep stage ordering deterministic and avoid exhausting the connection pool.
 * Business rejections affect one record, infrastructure failures abort the call. */
export async function runBulk(
  ids: string[],
  apply: (id: string) => Promise<unknown>,
): Promise<BulkResultDTO> {
  const result: BulkResultDTO = { succeeded: 0, failed: [] };
  for (const id of ids) {
    try {
      await apply(id);
      result.succeeded++;
    } catch (error) {
      if (
        !(error instanceof AppError) ||
        error.statusCode === 429 ||
        error.statusCode >= 500
      )
        throw error;
      result.failed.push({ id, code: error.code });
    }
  }
  return result;
}
