import { MAX_DEAL_TAGS } from "@pingo/shared-types";
import { ConflictError } from "@shared/error";
import type { InMemoryPipelinesRepository } from "./in-memory-pipelines.repository";
import type { InMemoryPipelineGroupsRepository } from "./in-memory-pipeline-groups.repository";
import type { ContactDealDTO } from "@pingo/shared-types";
import { randomUUID } from "node:crypto";
import type {
  AssigneeDTO,
  AvatarRef,
  UserAvatarRef,
} from "@pingo/shared-types";
import type { AssigneeTarget } from "@modules/activity/domain/value-object/actor";
import {
  Deal,
  type DealProps,
  lostReasonFor,
} from "@modules/pipeline/domain/entity/deal.entity";
import type {
  DealChange,
  CreateDealData,
  DealAssignment,
  DealBoardCounts,
  DealCard,
  DealColumnPage,
  DealColumnQuery,
  DealFilter,
  DealPlace,
  DealsReport,
  DealTagRef,
  DealTagsChange,
  IDealsRepository,
  ImportedDeal,
  StalledDeal,
  UpdateDealData,
} from "@modules/pipeline/domain/repository/deals-repository.interface";
import { sortsByPosition } from "@modules/pipeline/domain/value-object/deal-cursor";
import {
  isPositionTooLong,
  positionBetween,
  positionsBetween,
} from "@modules/pipeline/domain/value-object/deal-position";
import {
  assigneeUserNotFound,
  dealContactNotFound,
  dealStatusStageMismatch,
  pipelineStageNotFound,
} from "@modules/pipeline/domain/value-object/pipeline-errors";
import type { InMemoryPipelineStagesRepository } from "./in-memory-pipeline-stages.repository";

export interface InMemoryContact {
  id: string;
  accountId: string;
  name: string;
  email: string | null;
  phone: string | null;
  avatarRef?: AvatarRef;
  tags: DealTagRef[];
  deleted?: boolean;
}

const fold = (value: string): string =>
  value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

const isAssignedTo = (
  assignee: AssigneeDTO | null,
  target: AssigneeTarget,
): boolean =>
  target === null
    ? assignee === null
    : assignee?.type === target.type &&
      assignee.id === (target.type === "user" ? target.userId : target.agentId);

const userAssignee = (
  id: string,
  user: { name: string; avatarRef?: UserAvatarRef },
): AssigneeDTO => ({
  type: "user",
  id,
  name: user.name,
  avatarRef: user.avatarRef ?? "user-01",
});

const zeroTotals = () => ({ deals: 0, valueCents: 0 });

/** In-memory deals for specs, sorted like the `COLLATE "C"` column. With
 *  `stages` (`pipelineWorld`), deals go to the top of a stage like the
 *  database; `contacts` and `tags` fill the cards and the filters; `users`
 *  and `agents` are who a deal can be given to (by account). */
export class InMemoryDealsRepository implements IDealsRepository {
  readonly rows = new Map<string, DealProps>();
  private readonly stalledFor = new Map<string, number>();
  readonly contacts = new Map<string, InMemoryContact>();
  readonly tags = new Map<string, DealTagRef>();
  /** Without `avatarRef`, the user shows the first illustration. */
  readonly users = new Map<
    string,
    { accountId: string; name: string; avatarRef?: UserAvatarRef }
  >();
  readonly agents = new Map<
    string,
    { accountId: string; name: string; color: number }
  >();
  stages?: InMemoryPipelineStagesRepository;
  pipelines?: InMemoryPipelinesRepository;
  groups?: InMemoryPipelineGroupsRepository;

  addContact(contact: Partial<InMemoryContact> & { id: string }): void {
    this.contacts.set(contact.id, {
      accountId: "a",
      name: "Ana",
      email: null,
      phone: null,
      tags: [],
      ...contact,
    });
  }

  async findById(accountId: string, id: string): Promise<Deal | null> {
    const row = this.rows.get(id);
    return row?.accountId === accountId ? new Deal(row) : null;
  }

  async findCard(accountId: string, id: string): Promise<DealCard | null> {
    const row = this.rows.get(id);
    return row?.accountId === accountId ? this.toCard(row) : null;
  }

  async listByStage(accountId: string, stageId: string): Promise<Deal[]> {
    return this.inStage(accountId, stageId).map((row) => new Deal(row));
  }

  async listByContact(
    accountId: string,
    contactId: string,
    limit: number,
    before?: { at: Date; id: string },
  ): Promise<ContactDealDTO[]> {
    return [...this.rows.values()]
      .filter(
        (row) => row.accountId === accountId && row.contactId === contactId,
      )
      .filter(
        (row) =>
          !before ||
          row.createdAt < before.at ||
          (row.createdAt.getTime() === before.at.getTime() &&
            row.id < before.id),
      )
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          (a.id < b.id ? 1 : -1),
      )
      .slice(0, limit)
      .map((row) => {
        const pipeline = this.pipelines?.rows.get(row.pipelineId);
        const stage = this.stages?.rows.get(row.stageId);
        return {
          id: row.id,
          groupName: this.groups?.rows.get(pipeline?.groupId ?? "")?.name ?? "",
          pipelineId: row.pipelineId,
          pipelineName: pipeline?.name ?? "",
          stageId: row.stageId,
          stageName: stage?.name ?? "",
          stageColor: stage?.color ?? "gray",
          status: row.status,
          valueCents: row.valueCents ?? null,
          stageEnteredAt: row.stageEnteredAt.toISOString(),
          createdAt: row.createdAt.toISOString(),
          assignee: row.assignee ?? null,
        };
      });
  }

  async listColumn(
    accountId: string,
    query: DealColumnQuery,
  ): Promise<DealColumnPage> {
    const { after, sort, limit } = query;
    const byPosition = sortsByPosition(sort);
    const sign = sort === "shortestInStage" ? -1 : 1;
    const key = (row: DealProps): [string | number, string] => [
      byPosition ? row.position : row.stageEnteredAt.getTime(),
      row.id,
    ];
    const compare = (a: [string | number, string], b: typeof a): number =>
      (a[0] < b[0]
        ? -1
        : a[0] > b[0]
          ? 1
          : a[1] < b[1]
            ? -1
            : a[1] > b[1]
              ? 1
              : 0) * sign;
    const from: [string | number, string] | null = !after
      ? null
      : after.by === "position"
        ? [after.position, after.id]
        : [after.at.getTime(), after.id];
    const rows = this.matching(accountId, query.pipelineId, query.filter)
      .filter((row) => !query.stageId || row.stageId === query.stageId)
      .sort((a, b) => compare(key(a), key(b)))
      .filter((row) => !from || compare(key(row), from) > 0);
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      cards: page.map((row) => this.toCard(row)),
      next:
        rows.length > limit && last
          ? byPosition
            ? { by: "position", position: last.position, id: last.id }
            : { by: "time", at: last.stageEnteredAt, id: last.id }
          : null,
    };
  }

  async board(
    accountId: string,
    pipelineId: string,
    filter: DealFilter,
  ): Promise<DealBoardCounts> {
    const counts: DealBoardCounts = {
      byStage: new Map(),
      open: 0,
      won: 0,
      lost: 0,
    };
    for (const row of this.matching(accountId, pipelineId, filter)) {
      counts.byStage.set(
        row.stageId,
        (counts.byStage.get(row.stageId) ?? 0) + 1,
      );
      if (row.status === "OPEN") counts.open++;
      else if (row.status === "WON") counts.won++;
      else counts.lost++;
    }
    return counts;
  }

  async create(accountId: string, data: CreateDealData): Promise<Deal | null> {
    const stages =
      (await this.stages?.listByPipeline(accountId, data.pipelineId)) ?? [];
    if (stages.length === 0) return null;
    const stage = stages.find(({ id }) => id === data.stageId);
    if (!stage) throw pipelineStageNotFound();
    if (stage.isExit) throw dealStatusStageMismatch();
    const contact = this.contacts.get(data.contactId);
    if (!contact || contact.accountId !== accountId || contact.deleted) {
      throw dealContactNotFound();
    }
    const close = data.close;
    const target = close ? Deal.exitOf(stages) : stage;
    const now = new Date();
    const props: DealProps = {
      id: randomUUID(),
      accountId,
      pipelineId: data.pipelineId,
      stageId: target.id,
      contactId: data.contactId,
      position: this.topOf(accountId, target.id),
      tagIds: data.tagIds,
      assignee: this.available(accountId, data.assignee ?? null),
      status: close?.status ?? "OPEN",
      stageEnteredAt: now,
      reopenStageId: close ? stage.id : null,
      lostReason: close ? lostReasonFor(close.status, close.lostReason) : null,
      closedAt: close ? now : null,
      valueCents: data.valueCents ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.rows.set(props.id, props);
    return new Deal(props);
  }

  async importMany(
    accountId: string,
    pipelineId: string,
    stageId: string,
    contactIds: string[],
  ): Promise<ImportedDeal[] | null> {
    const stages =
      (await this.stages?.listByPipeline(accountId, pipelineId)) ?? [];
    if (stages.length === 0) return null;
    const stage = stages.find(({ id }) => id === stageId);
    if (!stage) throw pipelineStageNotFound();
    if (stage.isExit) throw dealStatusStageMismatch();
    const picked = contactIds.filter((id) => {
      const contact = this.contacts.get(id);
      return contact?.accountId === accountId && !contact.deleted;
    });
    const keys = positionsBetween(
      null,
      this.inStage(accountId, stageId)[0]?.position ?? null,
      picked.length,
    );
    const now = new Date();
    return picked.map((contactId, i) => {
      const id = randomUUID();
      this.rows.set(id, {
        id,
        accountId,
        pipelineId,
        stageId,
        contactId,
        position: keys[i] as string,
        tagIds: [],
        assignee: null,
        status: "OPEN",
        stageEnteredAt: now,
        reopenStageId: null,
        lostReason: null,
        closedAt: null,
        valueCents: null,
        createdAt: now,
        updatedAt: now,
      });
      return { id, contactId };
    });
  }

  async changeStatus(
    accountId: string,
    id: string,
    change: { status: Deal["status"]; lostReason: string | null },
    now: Date,
  ): Promise<DealChange | null> {
    const row = this.rows.get(id);
    if (row?.accountId !== accountId) return null;
    const deal = new Deal(row);
    const stages =
      (await this.stages?.listByPipeline(accountId, row.pipelineId)) ?? [];
    const target = deal.statusTarget(change.status, stages);
    const position = target ? this.topOf(accountId, target.id) : deal.position;
    const { state } = deal.withStatus(
      change.status,
      change.lostReason,
      stages,
      position,
      now,
    );
    const saved: DealProps = { ...row, ...state, updatedAt: now };
    this.rows.set(id, saved);
    return { before: deal, after: new Deal(saved) };
  }

  async move(
    accountId: string,
    id: string,
    place: DealPlace,
    now: Date,
  ): Promise<DealChange | null> {
    const row = this.rows.get(id);
    if (row?.accountId !== accountId) return null;
    const deal = new Deal(row);
    const stages =
      (await this.stages?.listByPipeline(accountId, row.pipelineId)) ?? [];
    const target = stages.find((stage) => stage.id === place.stageId);
    if (!target) throw pipelineStageNotFound();
    deal.moveTo(target, deal.position, now);
    const column = this.inStage(accountId, target.id).filter(
      (other) => other.id !== id,
    );
    const at = (anchorId?: string) =>
      column.findIndex((other) => other.id === anchorId);
    const before = at(place.beforeId);
    const after = at(place.afterId);
    const index = before >= 0 ? before + 1 : after >= 0 ? after : 0;
    let position = positionBetween(
      column[index - 1]?.position ?? null,
      column[index]?.position ?? null,
    );
    if (isPositionTooLong(position)) {
      const keys = positionsBetween(null, null, column.length + 1);
      column.forEach((other, i) =>
        this.rows.set(other.id, {
          ...other,
          position: keys[i < index ? i : i + 1] as string,
        }),
      );
      position = keys[index] as string;
    }
    const saved: DealProps = {
      ...row,
      ...deal.moveTo(target, position, now).state,
      updatedAt: now,
    };
    this.rows.set(id, saved);
    return { before: deal, after: new Deal(saved) };
  }

  async update(
    accountId: string,
    id: string,
    data: UpdateDealData,
  ): Promise<{ deal: Deal; valueBefore: number | null } | null> {
    const row = this.rows.get(id);
    if (row?.accountId !== accountId) return null;
    const saved = { ...row, valueCents: data.valueCents };
    this.rows.set(id, saved);
    return { deal: new Deal(saved), valueBefore: row.valueCents };
  }

  async changeTag(
    accountId: string,
    id: string,
    tagId: string,
    action: "tag" | "untag",
  ): Promise<DealTagsChange | null> {
    const row = this.rows.get(id);
    if (row?.accountId !== accountId) return null;
    const ids = new Set(row.tagIds);
    if (action === "tag") ids.add(tagId);
    else ids.delete(tagId);
    if (ids.size > MAX_DEAL_TAGS) throw new ConflictError("Too many deal tags");
    return this.setTags(accountId, id, [...ids]);
  }

  async setTags(
    accountId: string,
    id: string,
    tagIds: string[],
  ): Promise<DealTagsChange | null> {
    const row = this.rows.get(id);
    if (row?.accountId !== accountId) return null;
    const saved = { ...row, tagIds };
    this.rows.set(id, saved);
    const only = (some: string[], others: string[]) =>
      some
        .filter((tagId) => !others.includes(tagId))
        .map(
          (id) =>
            this.tags.get(id) ?? { id, label: id, color: "blue" as const },
        );
    return {
      deal: new Deal(saved),
      added: only(tagIds, row.tagIds),
      removed: only(row.tagIds, tagIds),
    };
  }

  async delete(accountId: string, id: string): Promise<boolean> {
    if (this.rows.get(id)?.accountId !== accountId) return false;
    return this.rows.delete(id);
  }

  async assign(
    accountId: string,
    id: string,
    target: AssigneeTarget,
  ): Promise<DealAssignment | null> {
    const row = this.rows.get(id);
    if (row?.accountId !== accountId) return null;
    const from = row.assignee;
    if (isAssignedTo(from, target)) {
      return { deal: new Deal(row), from, changed: false };
    }
    let assignee: AssigneeDTO | null = null;
    if (target?.type === "user") {
      const user = this.users.get(target.userId);
      if (user?.accountId !== accountId) throw assigneeUserNotFound();
      assignee = userAssignee(target.userId, user);
    } else if (target) {
      assignee = this.agentRef(target.agentId);
    }
    const saved: DealProps = { ...row, assignee };
    this.rows.set(id, saved);
    return { deal: new Deal(saved), from, changed: true };
  }

  async claimFree(
    accountId: string,
    id: string,
    target: NonNullable<AssigneeTarget>,
  ): Promise<{ deal: Deal; claimed: boolean } | null> {
    const row = this.rows.get(id);
    if (row?.accountId !== accountId) return null;
    const assignee = this.available(accountId, target);
    if (row.assignee || !assignee) {
      return { deal: new Deal(row), claimed: false };
    }
    const saved: DealProps = { ...row, assignee };
    this.rows.set(id, saved);
    return { deal: new Deal(saved), claimed: true };
  }

  async markStalledInternal(now: Date, limit: number): Promise<StalledDeal[]> {
    const late: StalledDeal[] = [];
    for (const row of this.rows.values()) {
      const pipeline = await this.pipelines?.findById(
        row.accountId,
        row.pipelineId,
      );
      const days = pipeline?.stalledDays;
      const entered = row.stageEnteredAt.getTime();
      if (
        late.length === limit ||
        !days ||
        row.status !== "OPEN" ||
        entered > now.getTime() - days * 86_400_000 ||
        this.stalledFor.get(row.id) === entered
      ) {
        continue;
      }
      this.stalledFor.set(row.id, entered);
      const stages = await this.stages?.listByPipeline(
        row.accountId,
        row.pipelineId,
      );
      late.push({
        accountId: row.accountId,
        deal: new Deal(row),
        stageId: row.stageId,
        stageName: stages?.find(({ id }) => id === row.stageId)?.name ?? "",
        stageEnteredAt: row.stageEnteredAt,
        stalledDays: days,
      });
    }
    return late;
  }

  async releaseAgentDeals(accountId: string, agentId: string): Promise<number> {
    const held = [...this.rows.values()].filter(
      ({ accountId: owner, assignee }) =>
        owner === accountId &&
        assignee?.type === "agent" &&
        assignee.id === agentId,
    );
    for (const row of held) this.rows.set(row.id, { ...row, assignee: null });
    return held.length;
  }

  async countDealsByAgent(accountId: string): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    for (const { accountId: owner, assignee } of this.rows.values()) {
      if (owner !== accountId || assignee?.type !== "agent") continue;
      counts.set(assignee.id, (counts.get(assignee.id) ?? 0) + 1);
    }
    return counts;
  }

  /** Null for a member who is not one of the account, as the database says. */
  private available(
    accountId: string,
    target: AssigneeTarget,
  ): AssigneeDTO | null {
    if (target?.type !== "user") {
      return target && this.agentRef(target.agentId);
    }
    const user = this.users.get(target.userId);
    return user?.accountId === accountId
      ? userAssignee(target.userId, user)
      : null;
  }

  private agentRef(agentId: string): AssigneeDTO {
    const agent = this.agents.get(agentId);
    return {
      type: "agent",
      id: agentId,
      name: agent?.name ?? "Agent",
      color: agent?.color ?? 0,
    };
  }

  private inStage(accountId: string, stageId: string): DealProps[] {
    return [...this.rows.values()]
      .filter((row) => row.accountId === accountId && row.stageId === stageId)
      .sort((a, b) =>
        a.position < b.position
          ? -1
          : a.position > b.position
            ? 1
            : a.id < b.id
              ? -1
              : 1,
      );
  }

  private topOf(accountId: string, stageId: string): string {
    return positionBetween(
      null,
      this.inStage(accountId, stageId)[0]?.position ?? null,
    );
  }

  private matching(
    accountId: string,
    pipelineId: string,
    filter: DealFilter,
  ): DealProps[] {
    const term = filter.search?.trim() ? fold(filter.search.trim()) : null;
    const digits = term?.replace(/\D/g, "") ?? "";
    const tagIds = new Set(filter.tagIds ?? []);
    const statuses = new Set(filter.statuses ?? []);
    return [...this.rows.values()].filter((row) => {
      if (row.accountId !== accountId || row.pipelineId !== pipelineId)
        return false;
      if (statuses.size > 0 && !statuses.has(row.status)) return false;
      if (filter.contactId && row.contactId !== filter.contactId) return false;
      if (filter.enteredBefore && row.stageEnteredAt > filter.enteredBefore) {
        return false;
      }
      const { assignee } = filter;
      if (assignee === "user" && row.assignee?.type !== "user") return false;
      if (assignee === "none" && row.assignee) return false;
      if (
        typeof assignee === "object" &&
        (row.assignee?.type !== "agent" || row.assignee.id !== assignee.agentId)
      ) {
        return false;
      }
      const contact = this.contacts.get(row.contactId);
      if (tagIds.size > 0) {
        const own = row.tagIds.some((tagId) => tagIds.has(tagId));
        const contacts =
          contact?.tags.some((tag) => tagIds.has(tag.id)) ?? false;
        if (!own && !contacts) return false;
      }
      if (term) {
        const text = fold(`${contact?.name ?? ""} ${contact?.email ?? ""}`);
        const phone =
          digits && contact?.phone?.replace(/\D/g, "").includes(digits);
        if (!text.includes(term) && !phone) return false;
      }
      return true;
    });
  }

  private toCard(row: DealProps): DealCard {
    const contact = this.contacts.get(row.contactId);
    return {
      id: row.id,
      pipelineId: row.pipelineId,
      stageId: row.stageId,
      status: row.status,
      stageEnteredAt: row.stageEnteredAt,
      lostReason: row.lostReason,
      closedAt: row.closedAt,
      valueCents: row.valueCents,
      createdAt: row.createdAt,
      contact: {
        id: row.contactId,
        name: contact?.name ?? "",
        email: contact?.email ?? null,
        phone: contact?.phone ?? null,
        avatarRef: contact?.avatarRef ?? "avatar-01",
      },
      contactTags: contact?.tags ?? [],
      dealTags: row.tagIds.flatMap((tagId) => this.tags.get(tagId) ?? []),
      assignee: row.assignee,
    };
  }

  async report(
    accountId: string,
    { from, to }: { from: Date; to: Date },
  ): Promise<DealsReport> {
    const within = (at: Date | null): boolean =>
      at !== null && at >= from && at < to;
    const report: DealsReport = { open: [], closed: [], created: [] };
    /** The row of `key` in `rows`, added with `zero` when it is not there. */
    const rowOf = <Row extends object>(
      rows: Row[],
      key: Partial<Row>,
      zero: Omit<Row, keyof typeof key>,
    ): Row => {
      const found = rows.find((row) =>
        Object.entries(key).every(
          ([name, value]) => row[name as keyof Row] === value,
        ),
      );
      if (found) return found;
      const row = { ...key, ...zero } as Row;
      rows.push(row);
      return row;
    };
    for (const deal of this.rows.values()) {
      if (deal.accountId !== accountId) continue;
      const { pipelineId, stageId, status, lostReason } = deal;
      const totals =
        status === "OPEN"
          ? rowOf(report.open, { pipelineId, stageId }, zeroTotals())
          : within(deal.closedAt)
            ? rowOf(
                report.closed,
                { pipelineId, status, lostReason },
                zeroTotals(),
              )
            : null;
      if (totals) {
        totals.deals += 1;
        totals.valueCents += deal.valueCents ?? 0;
      }
      if (within(deal.createdAt)) {
        rowOf(report.created, { pipelineId }, { deals: 0 }).deals += 1;
      }
    }
    return report;
  }
}
