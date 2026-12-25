import { randomUUID } from "node:crypto";
import type { AssigneeDTO } from "@pingo/shared-types";
import type { AssigneeTarget } from "@modules/activity/domain/value-object/actor";
import {
  PipelineWebhook,
  type PipelineWebhookConfig,
  type PipelineWebhookProps,
} from "@modules/pipeline/domain/entity/pipeline-webhook.entity";
import type {
  IPipelineWebhooksRepository,
  NewPipelineWebhookData,
  PipelineWebhookData,
  PipelineWebhookReceipt,
} from "@modules/pipeline/domain/repository/pipeline-webhooks-repository.interface";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { pipelineWebhookLimit } from "@modules/pipeline/domain/value-object/pipeline-errors";

/** In-memory webhooks for specs. With `pipelines`, a pipeline that is not
 *  the account's is refused like the database's foreign key; without it,
 *  any pipeline is. */
export class InMemoryPipelineWebhooksRepository implements IPipelineWebhooksRepository {
  readonly rows = new Map<string, PipelineWebhookProps>();
  private clock = Date.UTC(2026, 0, 1);

  constructor(private readonly pipelines?: IPipelinesRepository) {}

  private tick(): Date {
    this.clock += 1000;
    return new Date(this.clock);
  }

  seed(overrides: Partial<PipelineWebhookProps> = {}): PipelineWebhook {
    const now = this.tick();
    const row: PipelineWebhookProps = {
      id: randomUUID(),
      accountId: "a",
      pipelineId: "p1",
      publicId: `wh_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
      name: "Formulário",
      mode: "CONTACT",
      stageId: null,
      fields: [{ key: "email", field: "email" }],
      contactTagIds: [],
      dealTagIds: [],
      reuseContact: true,
      isActive: true,
      assignee: null,
      isAssigneeAvailable: true,
      sealedToken: null,
      receivedCount: 0,
      lastReceivedAt: null,
      createdAt: now,
      updatedAt: now,
      ...overrides,
    };
    this.rows.set(row.id, row);
    return new PipelineWebhook(row);
  }

  private own(accountId: string, id: string): PipelineWebhookProps | null {
    const row = this.rows.get(id);
    return row?.accountId === accountId ? row : null;
  }

  private async makeRoom(
    accountId: string,
    pipelineId: string,
    max: number,
    except?: string,
  ): Promise<boolean> {
    if (
      this.pipelines &&
      !(await this.pipelines.findById(accountId, pipelineId))
    ) {
      return false;
    }
    const count = [...this.rows.values()].filter(
      (row) =>
        row.accountId === accountId &&
        row.pipelineId === pipelineId &&
        row.id !== except,
    ).length;
    if (count >= max) throw pipelineWebhookLimit();
    return true;
  }

  async listByPipeline(
    accountId: string,
    pipelineId: string,
  ): Promise<PipelineWebhook[]> {
    return [...this.rows.values()]
      .filter(
        (row) => row.accountId === accountId && row.pipelineId === pipelineId,
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((row) => new PipelineWebhook(row));
  }

  async findById(
    accountId: string,
    id: string,
  ): Promise<PipelineWebhook | null> {
    const row = this.own(accountId, id);
    return row ? new PipelineWebhook(row) : null;
  }

  async create(
    accountId: string,
    data: NewPipelineWebhookData,
    max: number,
  ): Promise<PipelineWebhook | null> {
    if (!(await this.makeRoom(accountId, data.pipelineId, max))) return null;
    return this.seed({ ...data, accountId });
  }

  async update(
    accountId: string,
    id: string,
    data: PipelineWebhookData,
    max: number,
  ): Promise<PipelineWebhook | null> {
    const row = this.own(accountId, id);
    if (!row) return null;
    if (
      row.pipelineId !== data.pipelineId &&
      !(await this.makeRoom(accountId, data.pipelineId, max, id))
    ) {
      return null;
    }
    Object.assign(row, data, { updatedAt: this.tick() });
    return new PipelineWebhook(row);
  }

  async setActive(
    accountId: string,
    id: string,
    isActive: boolean,
  ): Promise<PipelineWebhook | null> {
    const row = this.own(accountId, id);
    if (!row) return null;
    Object.assign(row, { isActive, updatedAt: this.tick() });
    return new PipelineWebhook(row);
  }

  async setAssignee(
    accountId: string,
    id: string,
    target: AssigneeTarget,
  ): Promise<PipelineWebhook | null> {
    const row = this.own(accountId, id);
    if (!row) return null;
    const assignee: AssigneeDTO | null =
      target &&
      (target.type === "agent"
        ? { type: "agent", id: target.agentId, name: "SDR", color: 0 }
        : { type: "user", id: target.userId, name: "Ana" });
    Object.assign(row, { assignee, isAssigneeAvailable: true });
    return new PipelineWebhook(row);
  }

  async delete(accountId: string, id: string): Promise<PipelineWebhook | null> {
    const row = this.own(accountId, id);
    if (!row) return null;
    this.rows.delete(id);
    return new PipelineWebhook(row);
  }

  private byPublicId(publicId: string): PipelineWebhookProps | null {
    return (
      [...this.rows.values()].find((row) => row.publicId === publicId) ?? null
    );
  }

  async findConfigInternal(
    publicId: string,
  ): Promise<PipelineWebhookConfig | null> {
    const row = this.byPublicId(publicId);
    return row ? new PipelineWebhook(row).config : null;
  }

  async recordReceiptInternal(
    publicId: string,
    at: Date,
  ): Promise<PipelineWebhookReceipt> {
    const row = this.byPublicId(publicId);
    if (!row) return "gone";
    if (!row.isActive) return "paused";
    row.receivedCount += 1;
    row.lastReceivedAt = at;
    return "recorded";
  }
}
