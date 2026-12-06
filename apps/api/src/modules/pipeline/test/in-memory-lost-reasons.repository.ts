import { randomUUID } from "node:crypto";
import {
  LostReason,
  type LostReasonProps,
} from "@modules/pipeline/domain/entity/lost-reason.entity";
import type {
  ILostReasonsRepository,
  LostReasonPage,
  LostReasonPageQuery,
} from "@modules/pipeline/domain/repository/lost-reasons-repository.interface";

type Row = LostReasonProps & { deletedAt: Date | null };

/** Orders like the database: by label, then id (plain code-point order
 *  here; the specs use labels where both agree). */
const compare = (
  a: { label: string; id: string },
  b: { label: string; id: string },
): number =>
  a.label < b.label
    ? -1
    : a.label > b.label
      ? 1
      : a.id < b.id
        ? -1
        : a.id > b.id
          ? 1
          : 0;

/** In-memory lost reasons for specs, with one live label per account
 *  whatever its case. */
export class InMemoryLostReasonsRepository implements ILostReasonsRepository {
  readonly rows = new Map<string, Row>();

  seed(overrides: Partial<Row> = {}): LostReason {
    const row: Row = {
      id: randomUUID(),
      accountId: "a",
      label: `Motivo ${this.rows.size + 1}`,
      deletedAt: null,
      ...overrides,
    };
    this.rows.set(row.id, row);
    return new LostReason(row);
  }

  private live(accountId: string): Row[] {
    return [...this.rows.values()].filter(
      (row) => row.accountId === accountId && !row.deletedAt,
    );
  }

  async list(
    accountId: string,
    { search, after, limit }: LostReasonPageQuery,
  ): Promise<LostReasonPage> {
    const rows = this.live(accountId)
      .filter(
        (row) =>
          !search || row.label.toLowerCase().includes(search.toLowerCase()),
      )
      .filter((row) => !after || compare(row, after) > 0)
      .sort(compare);
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      reasons: page.map((row) => new LostReason(row)),
      next:
        rows.length > limit && last ? { label: last.label, id: last.id } : null,
    };
  }

  async findById(accountId: string, id: string): Promise<LostReason | null> {
    const row = this.live(accountId).find((candidate) => candidate.id === id);
    return row ? new LostReason(row) : null;
  }

  async findOrCreate(
    accountId: string,
    label: string,
  ): Promise<{ reason: LostReason; created: boolean }> {
    const found = this.live(accountId).find(
      (row) => row.label.toLowerCase() === label.toLowerCase(),
    );
    if (found) return { reason: new LostReason(found), created: false };
    return { reason: this.seed({ accountId, label }), created: true };
  }
}
