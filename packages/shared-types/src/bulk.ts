/** A batch is processed in order, with a separate transaction per record. */
export const MAX_BULK_RECORDS = 100;

export interface BulkResultDTO {
  succeeded: number;
  failed: { id: string; code: string }[];
}

export type BulkDealActionDTO =
  | { action: "tag" | "untag"; tagId: string }
  | { action: "move"; stageId: string }
  | ({ action: "status" } & import("./pipeline.js").UpdateDealStatusRequestDTO)
  | { action: "delete" };
