import { randomUUID } from "node:crypto";
import type {
  AccountEventFact,
  NewAccountEvent,
} from "@modules/activity/domain/entity/account-event.entity";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import {
  contactEmailTaken,
  contactPhoneTaken,
} from "@modules/contacts/application/service/contact-errors";
import {
  Contact,
  type ContactProps,
} from "@modules/contacts/domain/entity/contact.entity";
import type {
  ContactAudienceMember,
  ContactAudienceSelection,
  ContactBulkTagAction,
  ContactChanges,
  ContactFilter,
  ContactPage,
  CreateContactData,
  IContactsRepository,
} from "@modules/contacts/domain/repository/contacts-repository.interface";
import { contactChangeFacts } from "@modules/contacts/domain/value-object/contact-facts";
import type { InMemoryTagsRepository } from "./in-memory-tags.repository";

type Row = Omit<ContactProps, "tags"> & { tagIds: string[] };

/**
 * In-memory contacts for specs, with the database's rules: one live contact
 * per e-mail and per phone in an account, and a phone that only a deleted
 * contact holds goes to whom asks for it. The search is a plain substring.
 */
export class InMemoryContactsRepository implements IContactsRepository {
  readonly rows = new Map<string, Row>();
  /** Stands for the recipients of the e-mail campaigns (another module's
   *  table, which the list reads). */
  readonly campaignRecipients: {
    accountId: string;
    campaignId: string;
    contactId: string;
    skipped: boolean;
    opened?: boolean;
    clicked?: boolean;
  }[] = [];
  /** What the account's log got. */
  readonly events: NewAccountEvent[] = [];
  private clock = Date.UTC(2026, 0, 1);

  constructor(private readonly tags: InMemoryTagsRepository) {
    tags.countOf = (tagId) =>
      [...this.rows.values()].filter(
        (row) => !row.deletedAt && row.tagIds.includes(tagId),
      ).length;
  }

  private toEntity(row: Row): Contact {
    const tags = [...this.tags.rows.values()]
      .filter((tag) => row.tagIds.includes(tag.id))
      .map(({ id, label, color }) => ({ id, label, color }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return new Contact({ ...row, tags });
  }

  private log(row: Row, origin: ChangeOrigin, facts: AccountEventFact[]): void {
    this.events.push(
      ...facts.map((fact) => ({
        accountId: row.accountId,
        contactId: row.id,
        origin,
        ...fact,
      })),
    );
  }

  private live(accountId: string): Row[] {
    return [...this.rows.values()].filter(
      (row) => row.accountId === accountId && !row.deletedAt,
    );
  }

  private assertFree(row: Row): void {
    const others = this.live(row.accountId).filter(
      (other) => other.id !== row.id,
    );
    if (row.email && others.some((other) => other.email === row.email)) {
      throw contactEmailTaken();
    }
    if (
      row.phone &&
      others.some((other) => other.phone?.e164 === row.phone?.e164)
    ) {
      throw contactPhoneTaken();
    }
  }

  private releasePhone(row: Row): void {
    for (const other of this.rows.values()) {
      if (
        other.id !== row.id &&
        other.accountId === row.accountId &&
        other.deletedAt &&
        row.phone &&
        other.phone?.e164 === row.phone.e164
      ) {
        other.phone = null;
      }
    }
  }

  async findAudience(
    accountId: string,
    selection: ContactAudienceSelection,
    limit: number,
  ): Promise<ContactAudienceMember[]> {
    const rows =
      "contactIds" in selection
        ? this.live(accountId).filter((row) =>
            selection.contactIds.includes(row.id),
          )
        : this.matching(accountId, { ...selection, email: "any", limit });
    return rows
      .sort(
        (a, b) =>
          a.createdAt.getTime() - b.createdAt.getTime() ||
          a.id.localeCompare(b.id),
      )
      .slice(0, limit)
      .map(({ id, name, email, phone }) => ({
        id,
        name,
        email,
        phone: phone?.e164 ?? null,
      }));
  }

  private matching(accountId: string, filter: ContactFilter): Row[] {
    const term = filter.search?.toLowerCase();
    const digits = term?.replace(/\D/g, "");
    return this.live(accountId)
      .filter(
        (row) =>
          !term ||
          `${row.name} ${row.email ?? ""}`.toLowerCase().includes(term) ||
          (!!digits && !!row.phone?.e164.includes(digits)),
      )
      .filter(
        (row) =>
          !filter.tagIds ||
          (filter.tagMatch === "all"
            ? filter.tagIds.every((id) => row.tagIds.includes(id))
            : filter.tagIds.some((id) => row.tagIds.includes(id))),
      )
      .filter(
        (row) =>
          filter.email === "any" ||
          (filter.email === "with") === (row.email !== null),
      )
      .filter(
        (row) => !filter.createdFrom || row.createdAt >= filter.createdFrom,
      )
      .filter((row) => !filter.createdTo || row.createdAt <= filter.createdTo)
      .filter((row) => {
        const recipientOf = (campaignId: string) =>
          this.campaignRecipients.find(
            (r) =>
              r.accountId === accountId &&
              r.campaignId === campaignId &&
              r.contactId === row.id &&
              !r.skipped,
          );
        const {
          participated = [],
          notParticipated = [],
          opened = [],
          clicked = [],
        } = filter.campaigns ?? {};
        return (
          participated.every((id) => recipientOf(id)) &&
          !notParticipated.some((id) => recipientOf(id)) &&
          opened.every((id) => recipientOf(id)?.opened) &&
          clicked.every((id) => recipientOf(id)?.clicked)
        );
      })
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          b.id.localeCompare(a.id),
      );
  }

  async list(accountId: string, filter: ContactFilter): Promise<ContactPage> {
    const matching = this.matching(accountId, filter);
    const { after } = filter;
    const rest = after
      ? matching.filter(
          (row) =>
            row.createdAt < after.at ||
            (row.createdAt.getTime() === after.at.getTime() &&
              row.id < after.id),
        )
      : matching;
    const page = rest.slice(0, filter.limit);
    const last = page.at(-1);
    return {
      contacts: page.map((row) => this.toEntity(row)),
      next:
        rest.length > filter.limit && last
          ? { at: last.createdAt, id: last.id }
          : null,
      total: matching.length,
    };
  }

  async findById(accountId: string, id: string): Promise<Contact | null> {
    const row = this.live(accountId).find((other) => other.id === id);
    return row ? this.toEntity(row) : null;
  }

  async findForImport(
    accountId: string,
    email: string | null,
    e164: string | null,
  ): Promise<Contact | null> {
    const all = [...this.rows.values()].filter(
      (row) => row.accountId === accountId,
    );
    const pool = all.filter((row) => !row.deletedAt);
    const found =
      (email && pool.find((row) => row.email === email)) ||
      (e164 && pool.find((row) => row.phone?.e164 === e164));
    return found ? this.toEntity(found) : null;
  }

  async create(data: CreateContactData): Promise<Contact> {
    this.clock += 60_000;
    const row: Row = {
      id: randomUUID(),
      accountId: data.accountId,
      name: data.name,
      nameSource: data.nameSource,
      email: data.email,
      phone: data.phone,
      instagramUsername: null,
      avatarRef: "avatar-01",
      tagIds: [...data.tagIds],
      source: data.source,
      deletedAt: null,
      createdAt: new Date(this.clock),
      updatedAt: new Date(this.clock),
    };
    this.assertFree(row);
    this.releasePhone(row);
    this.rows.set(row.id, row);
    this.log(row, data.origin, [
      { type: "contact.created", payload: { source: data.source } },
    ]);
    return this.toEntity(row);
  }

  async update(
    accountId: string,
    id: string,
    changes: ContactChanges,
    origin: ChangeOrigin,
  ): Promise<Contact | null> {
    const current = this.rows.get(id);
    if (!current || current.accountId !== accountId || current.deletedAt) {
      return null;
    }
    const next: Row = {
      ...current,
      name: changes.name ?? current.name,
      nameSource: changes.nameSource ?? current.nameSource,
      email: changes.email === undefined ? current.email : changes.email,
      phone: changes.phone === undefined ? current.phone : changes.phone,
      avatarRef: changes.avatarRef ?? current.avatarRef,
      tagIds: [
        ...new Set([
          ...(changes.tagIds ?? current.tagIds),
          ...(changes.addTagIds ?? []),
        ]),
      ],
    };
    this.assertFree(next);
    this.releasePhone(next);
    this.rows.set(id, next);
    const after = this.toEntity(next);
    this.log(next, origin, contactChangeFacts(this.toEntity(current), after));
    return after;
  }

  async softDelete(
    accountId: string,
    id: string,
    origin: ChangeOrigin,
  ): Promise<boolean> {
    return (await this.bulkDelete(accountId, [id], origin)) > 0;
  }

  async bulkDelete(
    accountId: string,
    ids: string[],
    origin: ChangeOrigin,
  ): Promise<number> {
    const hit = this.live(accountId).filter((row) => ids.includes(row.id));
    for (const row of hit) {
      row.deletedAt = new Date();
      this.log(row, origin, [{ type: "contact.deleted", payload: {} }]);
    }
    return hit.length;
  }

  async bulkTag(
    accountId: string,
    ids: string[],
    action: ContactBulkTagAction,
    tagId: string,
    origin: ChangeOrigin,
  ): Promise<number> {
    const hit = this.live(accountId).filter((row) => ids.includes(row.id));
    const adds = action === "addTag";
    const changed = hit.filter((row) => row.tagIds.includes(tagId) !== adds);
    for (const row of changed) {
      row.tagIds = adds
        ? [...row.tagIds, tagId]
        : row.tagIds.filter((other) => other !== tagId);
      const label = this.tags.rows.get(tagId)?.label ?? tagId;
      this.log(row, origin, [
        {
          type: adds ? "contact.tagged" : "contact.untagged",
          payload: { tags: [{ id: tagId, label }] },
        },
      ]);
    }
    return adds ? hit.length : changed.length;
  }
}
