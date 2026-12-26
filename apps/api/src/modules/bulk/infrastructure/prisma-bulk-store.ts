import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { prisma } from "@core/database/prisma/prisma-client";
import { logger } from "@core/http/logger";
import type { Prisma, bulk_operation } from "@generated/prisma/client";
import type { BulkOperationDTO } from "@pingo/shared-types";
import {
  describe,
  type Command,
  type Owner,
  type BulkFailure,
  type BulkStore,
} from "../application/bulk-operations";
import type { IJobQueue } from "@shared/provider";
import { NotFoundError } from "@shared/error";
export const BULK_QUEUE = "crm-bulk";
export const summaryColumns = {
  id: true,
  kind: true,
  action: true,
  total: true,
  processed: true,
  failed: true,
  attempts: true,
  created_at: true,
  finished_at: true,
  retry_at: true,
  user_id: true,
} as const;
export function summary(
  row: Pick<bulk_operation, keyof typeof summaryColumns>,
): BulkOperationDTO {
  return {
    id: row.id,
    kind: row.kind as BulkOperationDTO["kind"],
    action: row.action as BulkOperationDTO["action"],
    status: row.finished_at
      ? row.failed === row.total
        ? "failed"
        : row.failed
          ? "partial"
          : "completed"
      : row.retry_at
        ? "retrying"
        : row.processed
          ? "running"
          : "queued",
    total: row.total,
    processed: row.processed,
    failed: row.failed,
    attempts: row.attempts,
    createdAt: row.created_at.toISOString(),
    finishedAt: row.finished_at?.toISOString() ?? null,
    retryAt: row.retry_at?.toISOString() ?? null,
    fromAgent: row.user_id === null,
  };
}

export function wake(accountId: string, runAt?: Date) {
  return container
    .resolve<IJobQueue>(DI_TOKENS.JobQueue)
    .enqueue(BULK_QUEUE, { accountId }, { key: accountId, runAt });
}

export class PrismaBulkStore implements BulkStore {
  async submit(owner: Owner, command: Command): Promise<BulkOperationDTO> {
    const { accountId } = owner;
    const aiActionId = "aiActionId" in owner ? owner.aiActionId : undefined;
    const data = {
      account_id: accountId,
      user_id: "userId" in owner ? owner.userId : null,
      agent_id: "agentId" in owner ? owner.agentId : null,
      token_id: "tokenId" in owner ? owner.tokenId : null,
      ai_action_id: aiActionId,
      ...describe(command),
      payload: command as unknown as Prisma.InputJsonValue,
    };
    const row = aiActionId
      ? await prisma.bulk_operation.upsert({
          where: { ai_action_id: aiActionId, account_id: accountId },
          create: data,
          update: {},
          select: summaryColumns,
        })
      : await prisma.bulk_operation.create({ data, select: summaryColumns });
    // The persisted cursor is the source of truth. The periodic sweep repairs
    // a crash or an unavailable queue between this commit and the wake-up.
    await wake(accountId).catch(() =>
      logger.warn({ accountId, operationId: row.id }, "bulk wake deferred"),
    );
    return summary(row);
  }
  async get(owner: Owner, id: string) {
    const row = await prisma.bulk_operation.findFirst({
      where: {
        account_id: owner.accountId,
        ...("agentId" in owner
          ? { OR: [{ id }, { ai_action_id: id }] }
          : { id }),
        ...("agentId" in owner
          ? { agent_id: owner.agentId }
          : "tokenId" in owner
            ? { token_id: owner.tokenId }
            : { user_id: owner.userId }),
      },
      select: { ...summaryColumns, failures: true, payload: true },
    });
    if (!row) throw new NotFoundError("Operation not found");
    const report =
      row.finished_at && row.action === "import" && row.kind === "contact"
        ? (row.payload as Prisma.JsonObject)["report"]
        : undefined;
    return {
      ...summary(row),
      failures: row.failures as unknown as BulkFailure[],
      report,
    };
  }
}
