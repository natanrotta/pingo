import { randomUUID } from "node:crypto";
import {
  Agent,
  type AgentProps,
} from "@modules/ai-actions/domain/entity/agent.entity";
import type {
  AccountAdmin,
  CreateAgentData,
  IAgentsRepository,
  UpdateAgentData,
} from "@modules/ai-actions/domain/repository/agents-repository.interface";
import { ConflictError } from "@shared/error";

/** In-memory agents for specs. A deleted one frees its key, as in the database. */
export class InMemoryAgentsRepository implements IAgentsRepository {
  private readonly rows = new Map<string, AgentProps>();
  readonly secrets = new Map<string, string | null>();
  readonly admins: AccountAdmin[] = [];
  /** Given up in a row, by agent. */
  readonly dead = new Map<string, number>();
  /** With something the brake stopped. */
  readonly looping = new Set<string>();
  private readonly toldAt = new Map<string, Date>();

  seed(overrides: Partial<AgentProps> = {}): Agent {
    const props: AgentProps = {
      id: randomUUID(),
      accountId: "account-1",
      key: `agent-${this.rows.size + 1}`,
      name: "Agent",
      color: 0,
      active: true,
      source: "dashboard",
      policy: {},
      responseWebhookUrl: null,
      hears: {},
      reach: { unassigned: false, pipelineIds: [], deviceIds: [] },
      hearsSince: new Date(Date.UTC(2026, 11, 1, 10)),
      queuePaused: null,
      confirmsDone: false,
      createdAt: new Date(Date.UTC(2026, 11, 1, 10, 0, this.rows.size)),
      deletedAt: null,
      ...overrides,
    };
    this.rows.set(props.id, props);
    return new Agent(props);
  }

  private live(accountId: string): AgentProps[] {
    return [...this.rows.values()].filter(
      (row) => row.accountId === accountId && row.deletedAt === null,
    );
  }

  async list(accountId: string): Promise<Agent[]> {
    return this.live(accountId).map((row) => new Agent(row));
  }

  /** Every module is on, for the accounts of a spec. */
  async listTakingWorkInternal(accountIds: string[]): Promise<Agent[]> {
    return accountIds
      .flatMap((accountId) => this.live(accountId))
      .map((row) => new Agent(row))
      .filter((agent) => agent.takesWork);
  }

  async count(accountId: string): Promise<number> {
    return this.live(accountId).length;
  }

  async findById(accountId: string, id: string): Promise<Agent | null> {
    const row = this.live(accountId).find((item) => item.id === id);
    return row ? new Agent(row) : null;
  }

  async findByKey(accountId: string, key: string): Promise<Agent | null> {
    const row = this.live(accountId).find((item) => item.key === key);
    return row ? new Agent(row) : null;
  }

  async findManyByIds(accountId: string, ids: string[]): Promise<Agent[]> {
    return [...this.rows.values()]
      .filter((row) => row.accountId === accountId && ids.includes(row.id))
      .map((row) => new Agent(row));
  }

  async create(data: CreateAgentData): Promise<Agent> {
    if (this.live(data.accountId).some((row) => row.key === data.key)) {
      throw new ConflictError("Unique constraint violation");
    }
    const { hears, reach, confirmsDone, ...rest } = data;
    return this.seed({
      ...rest,
      ...(hears && { hears }),
      ...(reach && { reach }),
      ...(confirmsDone !== undefined && { confirmsDone }),
      id: randomUUID(),
    });
  }

  async update(
    accountId: string,
    id: string,
    { responseWebhookSecret, queuePaused, ...data }: UpdateAgentData,
  ): Promise<Agent | null> {
    const row = this.live(accountId).find((item) => item.id === id);
    if (!row) return null;
    const changes = Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    );
    const next = { ...row, ...changes };
    if (queuePaused !== undefined) {
      next.queuePaused = queuePaused
        ? (row.queuePaused ?? { at: new Date(), reason: "manual" })
        : null;
    }
    this.rows.set(id, next);
    if (responseWebhookSecret !== undefined) {
      this.secrets.set(id, responseWebhookSecret);
    }
    return new Agent(next);
  }

  async findWebhookDestination(
    accountId: string,
    id: string,
  ): Promise<{ url: string; sealedSecret: string } | null> {
    const agent = await this.findById(accountId, id);
    const sealedSecret = this.secrets.get(id);
    return agent?.takesWork && agent.responseWebhookUrl && sealedSecret
      ? { url: agent.responseWebhookUrl, sealedSecret }
      : null;
  }

  async softDelete(accountId: string, id: string): Promise<boolean> {
    const row = this.live(accountId).find((item) => item.id === id);
    if (!row) return false;
    this.rows.set(id, { ...row, deletedAt: new Date(), active: false });
    return true;
  }

  async recordAccepted(_accountId: string, id: string): Promise<void> {
    this.dead.set(id, 0);
  }

  async recordDead(
    accountId: string,
    id: string,
    { gone, max }: { gone: boolean; max: number },
  ): Promise<"failures" | "gone" | null> {
    const row = this.live(accountId).find((item) => item.id === id);
    if (!row || row.queuePaused) return null;
    const dead = (this.dead.get(id) ?? 0) + 1;
    this.dead.set(id, dead);
    const reason = gone ? "gone" : dead >= max ? "failures" : null;
    if (reason) {
      this.rows.set(id, { ...row, queuePaused: { at: new Date(), reason } });
    }
    return reason;
  }

  async claimLoopNotices(before: Date): Promise<Agent[]> {
    const due = [...this.looping].filter(
      (id) => (this.toldAt.get(id) ?? before) <= before,
    );
    for (const id of due) this.toldAt.set(id, new Date());
    return due.map((id) => new Agent(this.rows.get(id)!));
  }

  async listAdmins(): Promise<AccountAdmin[]> {
    return this.admins;
  }
}
