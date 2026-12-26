import type { ErrorCode } from "@pingo/shared-types";
import { container } from "tsyringe";
import {
  canReadFeatureOptions,
  effectiveFeatures,
  isFeatureActive,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { prisma } from "@core/database/prisma/prisma-client";
import { withBulkItem } from "@core/database/transaction";
import type { JobWorkers } from "@core/provider/queue";
import type { bulk_operation, Prisma } from "@generated/prisma/client";
import {
  agentOrigin,
  type ChangeOrigin,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import type { IAgentWorkGateway } from "@modules/ai-actions/domain/provider/agent-work-gateway.interface";
import {
  BulkContactsUseCase,
  ImportContactsUseCase,
} from "@modules/contacts/application/use-case/contacts";
import { BulkTemplateUseCase } from "@modules/custom-fields/application/use-case/records/bulk-template.use-case";
import { customTemplateChanged } from "@modules/custom-fields/domain/value-object/custom-field-errors";
import { BulkDealsUseCase } from "@modules/pipeline/application/use-case/deals/bulk-deals.use-case";
import { ImportDealsUseCase } from "@modules/pipeline/application/use-case/deals";
import { AppError } from "@shared/error";
import type { ILoggerProvider } from "@shared/provider";
import { BULK_QUEUE, wake } from "./prisma-bulk-store";
import type { Command } from "../application/bulk-operations";

const DELAYS = [5000, 15000, 60000];
const TURN_SIZE = 40;
const SWEEP = "crm-bulk-sweep";

async function allowed(row: bulk_operation) {
  const { account_id, user_id, agent_id, token_id } = row;
  const feature = row.kind === "deal" ? "PIPELINE" : "CONTACTS";
  const tags = row.action === "tag" || row.action === "untag";
  if (user_id) {
    const m = await prisma.account_membership.findFirst({
      where: {
        user_id,
        account_id,
        deleted_at: null,
        user: { deleted_at: null, status: "ACTIVE" },
        account: { deleted_at: null },
      },
      select: {
        role: true,
        features: { select: { key: true } },
        account: { select: { features: { select: { key: true } } } },
      },
    });
    if (!m) return false;
    const access = {
      account: m.account.features.map((f) => f.key),
      membership: m.features.map((f) => f.key),
      role: m.role,
    };
    const keys = effectiveFeatures(access);
    return (
      keys.includes(feature) &&
      (!tags || keys.includes("TAGS") || canReadFeatureOptions(access, "TAGS"))
    );
  }
  const account = await prisma.account.findFirst({
    where: { id: account_id, deleted_at: null },
    select: { features: { select: { key: true } } },
  });
  const keys = account?.features.map((f) => f.key) ?? [];
  if (
    !isFeatureActive(keys, feature) ||
    (tags && !keys.includes("TAGS")) ||
    (row.kind === "contact" &&
      row.action === "import" &&
      !isFeatureActive(keys, "CONTACT_IMPORTS"))
  )
    return false;
  if (agent_id)
    return (
      isFeatureActive(keys, "MCP") &&
      keys.includes("AI_ACTIONS") &&
      !!(await prisma.agent.count({
        where: { account_id, id: agent_id, active: true, deleted_at: null },
      }))
    );
  return (
    !!token_id &&
    isFeatureActive(keys, "PUBLIC_API") &&
    !!(await prisma.api_token.count({
      where: { account_id, id: token_id, revoked_at: null },
    }))
  );
}

class Rejected extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
function target(command: Command, index: number) {
  switch (command.type) {
    case "contacts":
      return command.input.contactIds[index]!;
    case "deals":
      return command.input.ids[index]!;
    case "importContacts":
      return String(
        command.plan.groups[index]?.indexes[0] ??
          command.plan.rejected[index - command.plan.groups.length]!.index,
      );
    default:
      return command.ids[index]!;
  }
}

/** Who the events of a record say did it. The records go one by one, so the
 *  operation's id is what tells them as one mass operation. */
function originOf(row: bulk_operation): ChangeOrigin {
  const batch = row.total > 1 ? { batchId: row.id } : {};
  if (row.agent_id)
    return {
      ...agentOrigin(row.agent_id),
      ...(row.ai_action_id ? { aiActionId: row.ai_action_id } : {}),
      ...batch,
    };
  // A token of the API is the account's, not of one of its users.
  if (!row.user_id) return { actor: null, source: "api", ...batch };
  return {
    ...userOrigin(
      row.user_id,
      row.action === "import" ? "import" : "dashboard",
    ),
    ...batch,
  };
}

// A refusal must roll back any preliminary changes too.
async function applyRecord(
  row: bulk_operation,
  command: Command,
  id: string,
  tx: Prisma.TransactionClient,
) {
  const { account_id: accountId, agent_id: agentId } = row;
  const origin = originOf(row);
  switch (command.type) {
    case "contacts": {
      const { affected } = await container
        .resolve(BulkContactsUseCase)
        .execute({ ...command.input, accountId, contactIds: [id], origin });
      if (!affected && command.input.action !== "removeTag")
        throw new Rejected("CONTACT_NOT_FOUND");
      return;
    }
    case "deals": {
      const result = await container
        .resolve(BulkDealsUseCase)
        .execute(accountId, command.pipelineId, origin, {
          ...command.input,
          ids: [id],
        });
      if (result.failed[0]) throw new Rejected(result.failed[0].code);
      return;
    }
    case "template": {
      const { kind, templateId, action, updatedAt } = command;
      if (updatedAt) {
        const matching = await tx.$queryRaw<
          unknown[]
        >`SELECT 1 FROM custom_field_template WHERE account_id=${accountId} AND id=${templateId} AND updated_at=${new Date(updatedAt)} AND deleted_at IS NULL FOR SHARE`;
        if (!matching.length) throw customTemplateChanged();
      }
      if (agentId && kind === "deal")
        await container
          .resolve<IAgentWorkGateway>(DI_TOKENS.AgentWorkGateway)
          .requireDeal(accountId, id, agentId);
      const result = await container
        .resolve(BulkTemplateUseCase)
        .execute({ accountId, kind, templateId, action, ids: [id], origin });
      if (result.failed[0]) throw new Rejected(result.failed[0].code);
      return;
    }
    case "importDeals": {
      const result = await container.resolve(ImportDealsUseCase).execute({
        accountId,
        origin,
        pipelineId: command.pipelineId,
        stageId: command.stageId,
        contactIds: [id],
      });
      if (!result.created) throw new Rejected("CONTACT_NOT_FOUND");
      return;
    }
    case "importContacts": {
      const group = command.plan.groups[row.processed];
      if (!group)
        throw new Rejected(
          command.plan.rejected[row.processed - command.plan.groups.length]!
            .code,
        );
      const kept = await container
        .resolve(ImportContactsUseCase)
        .writeGroup(
          { accountId, source: agentId ? "MCP" : "API", origin },
          group,
          new Map(command.tags),
        );
      if (kept === null) command.report.created++;
      else command.report.updated++;
      const fields = [...new Set([...group.dropped, ...(kept ?? [])])].sort();
      if (fields.length)
        command.report.kept.push({ index: group.indexes[0]!, fields });
      await tx.bulk_operation.update({
        where: { id: row.id },
        data: {
          payload: contactPayload(command, row.processed + 1 === row.total),
        },
      });
      return;
    }
  }
}

// Discard names, addresses and phone numbers as soon as the job ends.
function contactPayload(
  command: Extract<Command, { type: "importContacts" }>,
  done: boolean,
) {
  if (done) command.report.rejected.sort((a, b) => a.index - b.index);
  return (done
    ? { report: command.report }
    : command) as unknown as Prisma.InputJsonValue;
}

function checkpoint(row: bulk_operation) {
  return {
    id: row.id,
    account_id: row.account_id,
    processed: row.processed,
    attempts: row.attempts,
    finished_at: null,
  };
}
function advance(row: bulk_operation, count = 1) {
  const done = row.processed + count === row.total;
  return {
    processed: row.processed + count,
    attempts: 0,
    retry_at: null,
    ...(done ? { finished_at: new Date(), payload: {} } : {}),
  };
}
export function retryDelay(error: unknown, attempts: number) {
  if (
    error instanceof Rejected ||
    (error instanceof AppError &&
      error.statusCode < 500 &&
      error.statusCode !== 429)
  )
    return undefined;
  return DELAYS[attempts];
}
async function refuse(
  row: bulk_operation,
  id: string,
  code: string,
  count = 1,
) {
  // Bound the diagnostic sample even if every id was refused.
  const failures = row.failures as Prisma.JsonArray;
  const command = row.payload as unknown as Command;
  if (command.type === "importContacts") {
    for (let i = row.processed; i < row.processed + count; i++) {
      const indexes = command.plan.groups[i]?.indexes ?? [
        command.plan.rejected[i - command.plan.groups.length]!.index,
      ];
      for (const index of indexes)
        command.report.rejected.push({ index, code: code as ErrorCode });
    }
  }
  const result = await prisma.bulk_operation.updateMany({
    where: checkpoint(row),
    data: {
      ...advance(row, count),
      ...(command.type === "importContacts"
        ? {
            payload: contactPayload(
              command,
              row.processed + count === row.total,
            ),
          }
        : {}),
      failed: { increment: count },
      ...(failures.length < 100
        ? { failures: [...failures, { id, code, count }] }
        : {}),
    },
  });
  return result.count === 1;
}

export async function processTurn(
  accountId: string,
  logger: Pick<ILoggerProvider, "error">,
) {
  const row = await prisma.bulk_operation.findFirst({
    where: { account_id: accountId, finished_at: null },
    orderBy: [{ created_at: "asc" }, { id: "asc" }],
  });
  if (!row) return;
  if (row.retry_at && row.retry_at.getTime() > Date.now())
    return wake(accountId, row.retry_at);
  const command = row.payload as unknown as Command;
  if (!(await allowed(row))) {
    await refuse(
      row,
      target(command, row.processed),
      "FORBIDDEN",
      row.total - row.processed,
    );
    return wake(accountId);
  }
  const end = Math.min(row.processed + TURN_SIZE, row.total);
  const deadline = Date.now() + 15000;
  while (row.processed < end && Date.now() < deadline) {
    const id = target(command, row.processed);
    try {
      // Freeze the import's tag allocation once, with the original creation cap.
      if (command.type === "importContacts" && !command.tags) {
        command.tags = await withBulkItem(async (tx) => {
          const tags = [
            ...(await container
              .resolve(ImportContactsUseCase)
              .tagIdsByLabel(accountId, command.plan.labels)),
          ];
          const assigned = new Map(tags);
          command.report.ignoredTags = command.plan.labels
            .filter((label) => !assigned.has(label.toLowerCase()))
            .slice(0, 100);
          await tx.bulk_operation.update({
            where: checkpoint(row),
            data: {
              payload: { ...command, tags } as unknown as Prisma.InputJsonValue,
            },
          });
          return tags;
        });
      }
      const advanced = await withBulkItem(async (tx) => {
        // Lock and compare the cursor before doing any work. An expired job
        // delivered twice must not create another deal or event.
        const lock = await tx.bulk_operation.updateMany({
          where: checkpoint(row),
          data: advance(row),
        });
        if (!lock.count) return false;
        await applyRecord(row, command, id, tx);
        return true;
      });
      if (!advanced) break;
    } catch (error) {
      const delay = retryDelay(error, row.attempts);
      if (delay !== undefined) {
        const retry_at = new Date(Date.now() + delay);
        await prisma.bulk_operation.updateMany({
          where: checkpoint(row),
          data: { attempts: { increment: 1 }, retry_at },
        });
        return wake(accountId, retry_at);
      }
      const code =
        error instanceof Rejected || error instanceof AppError
          ? error.code
          : "INTERNAL_ERROR";
      if (row.attempts)
        logger.error({ operationId: row.id, code }, "bulk retries exhausted");
      if (!(await refuse(row, id, code))) break;
      row.failed++;
      (row.failures as Prisma.JsonArray).push({ id, code, count: 1 });
    }
    row.processed++;
    row.attempts = 0;
  }
  await wake(accountId);
}

export async function startBulkJobs(
  workers: JobWorkers,
  logger: Pick<ILoggerProvider, "error">,
) {
  await workers.work<{ accountId: string }>(
    BULK_QUEUE,
    { concurrency: 2 },
    ({ accountId }) => processTurn(accountId, logger),
  );
  await workers.work(SWEEP, { concurrency: 1 }, async () => {
    const accounts = await prisma.bulk_operation.groupBy({
      by: ["account_id"],
      where: { finished_at: null },
    });
    for (const { account_id } of accounts) await wake(account_id);
    await prisma.bulk_operation.deleteMany({
      where: { finished_at: { lt: new Date(Date.now() - 30 * 86400000) } },
    });
  });
  await workers.schedule(SWEEP, "* * * * *");
}
