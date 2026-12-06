import { randomUUID } from "node:crypto";
import {
  Deal,
  type DealProps,
  lostReasonFor,
} from "@modules/pipeline/domain/entity/deal.entity";
import type {
  CreateDealData,
  DealBoardCounts,
  DealCard,
  DealColumnPage,
  DealColumnQuery,
  DealFilter,
  DealPlace,
  DealTagRef,
  IDealsRepository,
} from "@modules/pipeline/domain/repository/deals-repository.interface";
import { sortsByPosition } from "@modules/pipeline/domain/value-object/deal-cursor";
import {
  isPositionTooLong,
  positionBetween,
  positionsBetween,
} from "@modules/pipeline/domain/value-object/deal-position";
import {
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
  tags: DealTagRef[];
  deleted?: boolean;
}

const fold = (value: string): string =>
  value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/** In-memory deals for specs, sorted like the `COLLATE "C"` column. With
 *  `stages` (`pipelineWorld`), deals go to the top of a stage like the
 *  database; `contacts` and `tags` fill the cards and the filters. */
export class InMemoryDealsRepository implements IDealsRepository {
  readonly rows = new Map<string, DealProps>();
  readonly contacts = new Map<string, InMemoryContact>();
  readonly tags = new Map<string, DealTagRef>();
  stages?: InMemoryPipelineStagesRepository;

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
      .filter((row) => row.stageId === query.stageId)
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
      status: close?.status ?? "OPEN",
      stageEnteredAt: now,
      reopenStageId: close ? stage.id : null,
      lostReason: close ? lostReasonFor(close.status, close.lostReason) : null,
      closedAt: close ? now : null,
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
  ): Promise<number | null> {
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
    picked.forEach((contactId, i) => {
      const id = randomUUID();
      this.rows.set(id, {
        id,
        accountId,
        pipelineId,
        stageId,
        contactId,
        position: keys[i] as string,
        tagIds: [],
        status: "OPEN",
        stageEnteredAt: now,
        reopenStageId: null,
        lostReason: null,
        closedAt: null,
        createdAt: now,
        updatedAt: now,
      });
    });
    return picked.length;
  }

  async contactsIn(
    accountId: string,
    pipelineId: string,
    contactIds: string[],
  ): Promise<string[]> {
    const wanted = new Set(contactIds);
    const found = new Set<string>();
    for (const row of this.rows.values()) {
      if (
        row.accountId === accountId &&
        row.pipelineId === pipelineId &&
        wanted.has(row.contactId)
      ) {
        found.add(row.contactId);
      }
    }
    return [...found];
  }

  async changeStatus(
    accountId: string,
    id: string,
    change: { status: Deal["status"]; lostReason: string | null },
    now: Date,
  ): Promise<Deal | null> {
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
    return new Deal(saved);
  }

  async move(
    accountId: string,
    id: string,
    place: DealPlace,
    now: Date,
  ): Promise<Deal | null> {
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
    return new Deal(saved);
  }

  async setTags(
    accountId: string,
    id: string,
    tagIds: string[],
  ): Promise<boolean> {
    const row = this.rows.get(id);
    if (row?.accountId !== accountId) return false;
    this.rows.set(id, { ...row, tagIds });
    return true;
  }

  async delete(accountId: string, id: string): Promise<boolean> {
    if (this.rows.get(id)?.accountId !== accountId) return false;
    return this.rows.delete(id);
  }

  async recentLostReasons(accountId: string, limit: number): Promise<string[]> {
    const seen = new Set<string>();
    return [...this.rows.values()]
      .filter(
        (row) => row.accountId === accountId && row.lostReason && row.closedAt,
      )
      .sort(
        (a, b) => (b.closedAt?.getTime() ?? 0) - (a.closedAt?.getTime() ?? 0),
      )
      .flatMap((row) => {
        const reason = row.lostReason as string;
        if (seen.has(reason.toLowerCase())) return [];
        seen.add(reason.toLowerCase());
        return [reason];
      })
      .slice(0, limit);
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
      createdAt: row.createdAt,
      contact: {
        id: row.contactId,
        name: contact?.name ?? "",
        email: contact?.email ?? null,
        phone: contact?.phone ?? null,
      },
      contactTags: contact?.tags ?? [],
      dealTags: row.tagIds.flatMap((tagId) => this.tags.get(tagId) ?? []),
    };
  }
}
