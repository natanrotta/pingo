import { serialize, deserialize } from "node:v8";
import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { prisma } from "./prisma/prisma-client";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";
import type { IJobQueue } from "@shared/provider/job-queue.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import type {
  DeferredEvent,
  IEventInbox,
  ILeadReceipts,
} from "@shared/provider/event-inbox.interface";
import { ConflictError } from "@shared/error";
import { recoverPages } from "@shared/util/recovery";

export const INBOX_QUEUE = "event-inbox";
const DAY = 86400000;
type Apply = (event: DeferredEvent) => Promise<boolean | "ignored">;

/** Persist before acknowledging the sender. The queue carries an opaque key only.
 * The first synchronous application already consumed reservation one. */
@injectable()
export class EventInbox implements IEventInbox, ILeadReceipts {
  constructor(
    @inject(DI_TOKENS.SecretCipher) private readonly cipher: IContentCipher,
    @inject(DI_TOKENS.JobQueue) private readonly jobs: IJobQueue,
    @inject(DI_TOKENS.LoggerProvider) private readonly logger: ILoggerProvider,
  ) {}
  private async wake(id: string, runAt: Date) {
    try {
      await this.jobs.enqueue(INBOX_QUEUE, { id }, { key: id, runAt });
    } catch {
      this.logger.warn({ inboxId: id }, "event inbox wake deferred to sweep");
    }
  }
  async schedule(event: DeferredEvent, key?: string) {
    const { source, accountId, targetId, kind, payload } = event;
    const id = this.cipher.fingerprint(
      JSON.stringify([source, accountId, targetId, kind, key ?? payload]),
    );
    const due = new Date(Date.now() + 1000);
    // Node's structured clone format round-trips Date and Buffer. Only open
    // authenticated bytes sealed here, bound to this tenant and destination.
    const context = JSON.stringify([id, source, accountId, targetId]);
    const body = this.cipher.seal(
      context,
      serialize(payload).toString("base64"),
    );
    const result = await prisma.event_inbox.createMany({
      data: [
        {
          id,
          source,
          account_id: accountId,
          target_id: targetId,
          kind,
          body,
          due_at: due,
        },
      ],
      skipDuplicates: true,
    });
    if (result.count) await this.wake(id, due);
  }
  async process(id: string, apply: Apply) {
    const now = new Date();
    const [row] = await prisma.event_inbox.updateManyAndReturn({
      where: {
        id,
        state: { in: ["waiting", "leased"] },
        due_at: { lte: now },
        attempts: { lt: 3 },
        created_at: { gt: new Date(now.getTime() - DAY) },
      },
      data: {
        state: "leased",
        attempts: { increment: 1 },
        due_at: new Date(now.getTime() + 120000),
      },
    });
    if (!row) {
      await prisma.event_inbox.updateMany({
        where: { id, state: "leased", attempts: 3, due_at: { lte: now } },
        data: { state: "unknown", body: null, finished_at: now },
      });
      return;
    }
    const {
      source,
      account_id: accountId,
      target_id: targetId,
      kind,
      attempts,
    } = row;
    let state = "unreadable";
    const plain =
      row.body &&
      this.cipher.open(
        JSON.stringify([id, source, accountId, targetId]),
        row.body,
      );
    if (
      plain &&
      (source === "instagram" || source === "whatsapp" || source === "email")
    ) {
      try {
        const payload: unknown = deserialize(Buffer.from(plain, "base64"));
        const result = await apply({
          source,
          accountId,
          targetId,
          kind,
          payload,
        });
        state =
          result === "ignored" ? "ignored" : result ? "applied" : "waiting";
      } catch {
        state = "waiting";
      }
    }
    if (state === "waiting" && attempts >= 3) state = "exhausted";
    const next = new Date(Date.now() + 30000);
    const updated = await prisma.event_inbox.updateMany({
      where: { id, state: "leased", attempts, due_at: row.due_at },
      data:
        state === "waiting"
          ? { state, due_at: next }
          : { state, body: null, finished_at: new Date() },
    });
    if (!updated.count) return;
    this.logger.info(
      { inboxId: id, accountId, source, attempts, state },
      "event inbox result",
    );
    if (state === "waiting") await this.wake(id, next);
  }
  async sweep(now = new Date()) {
    const yesterday = new Date(now.getTime() - DAY);
    await prisma.event_inbox.updateMany({
      where: {
        state: { in: ["waiting", "leased"] },
        created_at: { lte: yesterday },
        due_at: { lte: now },
      },
      data: { state: "expired", finished_at: now, body: null },
    });
    await prisma.event_inbox.deleteMany({
      where: { finished_at: { lt: new Date(now.getTime() - 30 * DAY) } },
      limit: 2000,
    });
    await prisma.destination_revision.deleteMany({
      where: { created_at: { lt: new Date(now.getTime() - 30 * DAY) } },
      limit: 2000,
    });
    await prisma.lead_receipt.deleteMany({
      where: { created_at: { lt: new Date(now.getTime() - 7 * DAY) } },
      limit: 2000,
    });
    await recoverPages<{ id: string }>(
      500,
      (after) =>
        prisma.event_inbox.findMany({
          where: {
            state: { in: ["waiting", "leased"] },
            due_at: { lte: now },
            id: { gt: after?.id ?? "" },
          },
          take: 500,
          orderBy: { id: "asc" },
          select: { id: true },
        }),
      (row) => this.wake(row.id, now),
    );
  }
  // Reserve the submission before any side effect. An ambiguous partial write
  // stays fenced, so an automatic replay cannot create a second deal.
  async once<T>(
    accountId: string,
    endpoint: string,
    key: string,
    payload: unknown,
    run: () => Promise<T>,
  ): Promise<T> {
    const id = this.cipher.fingerprint(
      JSON.stringify(["lead", accountId, endpoint, key]),
    );
    const fingerprint = this.cipher.fingerprint(JSON.stringify(payload));
    const created = await prisma.lead_receipt.createMany({
      data: [{ id, account_id: accountId, fingerprint }],
      skipDuplicates: true,
    });
    if (!created.count) {
      const previous = await prisma.lead_receipt.findFirst({
        where: { id, account_id: accountId, fingerprint },
      });
      const data = previous?.result && this.cipher.open(id, previous.result);
      if (!data) throw new ConflictError("Submission key already reserved");
      return JSON.parse(data) as T;
    }
    const receipt = await run();
    await prisma.lead_receipt.update({
      where: { id },
      data: { result: this.cipher.seal(id, JSON.stringify(receipt)) },
    });
    return receipt;
  }
}
