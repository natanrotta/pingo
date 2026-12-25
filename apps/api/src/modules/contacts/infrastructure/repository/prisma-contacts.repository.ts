import { injectable } from "tsyringe";
import type { AvatarRef, DeviceType } from "@pingo/shared-types";
import {
  appendAccountEvents,
  type AssigneeColumns,
  assigneeTargetOf,
} from "@core/database/append-account-event";
import { appendDealsRemoved } from "@core/database/append-deals-removed";
import { replaceCustomFields } from "@core/database/custom-field-tables";
import { prisma } from "@core/database/prisma/prisma-client";
import { inTransaction } from "@core/database/transaction";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { Prisma } from "@generated/prisma/client";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import {
  contactEmailTaken,
  contactPhoneTaken,
} from "@modules/contacts/application/service/contact-errors";
import { Contact } from "@modules/contacts/domain/entity/contact.entity";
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
import {
  type Phone,
  phoneFromE164,
} from "@modules/contacts/domain/value-object/phone";
import type { AppError } from "@shared/error";
import { containsPattern } from "@shared/util/search-terms";

const include = {
  phone: true,
  tags: { include: { tag: true } },
  // The latest username Instagram gave for the person, if any.
  identities: {
    where: { channel: "INSTAGRAM", identifier_type: "IG_USERNAME" },
    select: { external_id: true },
    orderBy: { updated_at: "desc" },
    take: 1,
  },
} satisfies Prisma.contactInclude;

type ContactRow = Prisma.contactGetPayload<{ include: typeof include }>;

/** A search typed as a number ("+55 (48) 9910") is also looked for in the
 *  phones, by its digits. */
const PHONE_LIKE = /^[\d\s+().-]+$/;

/** A search the client wrote can be made slow: it gives up instead of holding
 *  a connection. */
const bounded = <T>(
  query: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> =>
  prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL statement_timeout = '4s'`;
    return query(tx);
  });

const inOrderOf = <T extends { id: string }>(ids: string[], rows: T[]): T[] => {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => byId.get(id) ?? []);
};

/** The uniques a contact's write can break, by the name the driver gives. */
const CONFLICTS: [string, () => AppError][] = [
  ["contact_email_key", contactEmailTaken],
  ["contact_phone_id_key", contactPhoneTaken],
  ["phone_account_id_owner_type_e164_key", contactPhoneTaken],
];

/** Which unique a write broke; any other is left to `mapPrismaError`. */
const uniqueConflict = (error: unknown): AppError | null => {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== "P2002"
  ) {
    return null;
  }
  const meta = JSON.stringify(error.meta ?? {});
  return CONFLICTS.find(([name]) => meta.includes(name))?.[1]() ?? null;
};

@injectable()
export class PrismaContactsRepository implements IContactsRepository {
  private toEntity(row: ContactRow): Contact {
    return new Contact({
      id: row.id,
      accountId: row.account_id,
      name: row.name,
      nameSource: row.name_source,
      email: row.email,
      phone: row.phone ? phoneFromE164(row.phone.e164) : null,
      instagramUsername: row.identities[0]?.external_id ?? null,
      // The CHECK keeps it in the range.
      avatarRef: row.avatar_ref as AvatarRef,
      tags: row.tags
        .map(({ tag }) => ({ id: tag.id, label: tag.label, color: tag.color }))
        .sort((a, b) => a.label.localeCompare(b.label)),
      source: row.source,
      deletedAt: row.deleted_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  private filterSql(accountId: string, filter: ContactFilter): Prisma.Sql {
    const { search, tagIds, tagMatch, email, createdFrom, createdTo } = filter;
    const { participated, notParticipated, opened, clicked } =
      filter.campaigns ?? {};
    const term = search?.trim();
    const digits = term && PHONE_LIKE.test(term) ? term.replace(/\D/g, "") : "";
    // The trigrams of `contact_search_idx` and `phone_search_idx`: the same
    // expressions, the same fold.
    const matches = term
      ? Prisma.sql`AND (contact_search_text(c.name, c.email) LIKE ${containsPattern(term)}
          ${
            digits
              ? Prisma.sql`OR EXISTS (SELECT 1 FROM phone p
                  WHERE p.id = c.phone_id AND p.e164 LIKE ${containsPattern(digits)})`
              : Prisma.empty
          })`
      : Prisma.empty;
    const tags = !tagIds
      ? Prisma.empty
      : tagMatch === "all"
        ? Prisma.sql`AND (SELECT count(*) FROM contact_tag ct
            WHERE ct.contact_id = c.id AND ct.tag_id = ANY(${tagIds}::text[]))
            = ${tagIds.length}`
        : Prisma.sql`AND EXISTS (SELECT 1 FROM contact_tag ct
            WHERE ct.contact_id = c.id AND ct.tag_id = ANY(${tagIds}::text[]))`;
    // The recipients of `email-marketing`'s campaigns, read here as a table:
    // importing that module would close a cycle (it reads the contacts). A
    // recipient SKIPPED (no e-mail, unsubscribed, canceled) never took part.
    // Scoped by the account, so another account's campaign matches nothing.
    // What a contact merged into this one was sent is this one's.
    const tookPart = (
      ids: string[],
      inHowMany: number,
      did = Prisma.empty,
    ): Prisma.Sql =>
      Prisma.sql`(WITH RECURSIVE took AS (
          SELECT r.campaign_id, r.contact_id FROM email_campaign_recipient r
          WHERE r.account_id = ${accountId}
            AND r.campaign_id = ANY(${ids}::text[]) AND r.status <> 'SKIPPED' ${did}
          UNION
          SELECT took.campaign_id, m.merged_into_id FROM took
          JOIN contact m ON m.id = took.contact_id
          WHERE m.account_id = ${accountId} AND m.merged_into_id IS NOT NULL)
        SELECT contact_id FROM took GROUP BY contact_id
        HAVING count(DISTINCT campaign_id) >= ${inHowMany})`;
    const everyOne = (ids: string[] | undefined, did?: Prisma.Sql) =>
      ids?.length
        ? Prisma.sql`AND c.id IN ${tookPart(ids, ids.length, did)}`
        : Prisma.empty;
    const campaigns = Prisma.sql`${everyOne(participated)}
      ${everyOne(opened, Prisma.sql`AND r.opened_at IS NOT NULL`)}
      ${everyOne(clicked, Prisma.sql`AND r.clicked_at IS NOT NULL`)}
      ${
        notParticipated?.length
          ? Prisma.sql`AND c.id NOT IN ${tookPart(notParticipated, 1)}`
          : Prisma.empty
      }`;
    return Prisma.sql`c.account_id = ${accountId}
      AND c.deleted_at IS NULL
      ${email === "with" ? Prisma.sql`AND c.email IS NOT NULL` : Prisma.empty}
      ${email === "without" ? Prisma.sql`AND c.email IS NULL` : Prisma.empty}
      ${createdFrom ? Prisma.sql`AND c.created_at >= ${createdFrom}` : Prisma.empty}
      ${createdTo ? Prisma.sql`AND c.created_at <= ${createdTo}` : Prisma.empty}
      ${tags}
      ${campaigns}
      ${matches}`;
  }

  async list(accountId: string, filter: ContactFilter): Promise<ContactPage> {
    const where = this.filterSql(accountId, filter);
    const { after, limit } = filter;
    try {
      const { rows, total } = await bounded(async (tx) => {
        // One connection in a transaction. Only count when requested.
        const rows = await tx.$queryRaw<{ id: string; created_at: Date }[]>`
            SELECT c.id, c.created_at FROM contact c
            WHERE ${where}
              ${
                after
                  ? Prisma.sql`AND (c.created_at, c.id) < (${after.at}, ${after.id})`
                  : Prisma.empty
              }
            ORDER BY c.created_at DESC, c.id DESC
            LIMIT ${limit + 1}`;
        if (filter.includeTotal === false) return { rows, total: undefined };
        const [{ total }] = await tx.$queryRaw<[{ total: number }]>`
          SELECT count(*)::int AS total FROM contact c WHERE ${where}`;
        return { rows, total };
      });
      const page = rows.slice(0, limit);
      const ids = page.map(({ id }) => id);
      const contacts =
        ids.length === 0
          ? []
          : await prisma.contact.findMany({
              where: {
                account_id: accountId,
                deleted_at: null,
                id: { in: ids },
              },
              include,
            });
      const last = page.at(-1);
      return {
        contacts: inOrderOf(ids, contacts).map((row) => this.toEntity(row)),
        next:
          rows.length > limit && last
            ? { at: last.created_at, id: last.id }
            : null,
        total,
      };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findAudience(
    accountId: string,
    selection: ContactAudienceSelection,
    limit: number,
  ): Promise<ContactAudienceMember[]> {
    const where =
      "contactIds" in selection
        ? Prisma.sql`c.account_id = ${accountId} AND c.deleted_at IS NULL
            AND c.id = ANY(${selection.contactIds}::text[])`
        : this.filterSql(accountId, {
            ...selection,
            email: "any",
            limit,
          });
    try {
      return await bounded(
        (tx) =>
          tx.$queryRaw<ContactAudienceMember[]>`
          SELECT c.id, c.name, c.email, p.e164 AS phone FROM contact c
          LEFT JOIN phone p ON p.id = c.phone_id
          WHERE ${where}
          ORDER BY c.created_at, c.id
          LIMIT ${limit}`,
      );
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findById(accountId: string, id: string): Promise<Contact | null> {
    try {
      const row = await prisma.contact.findFirst({
        where: { id, account_id: accountId, deleted_at: null },
        include,
      });
      return row ? this.toEntity(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findForImport(
    accountId: string,
    email: string | null,
    e164: string | null,
  ): Promise<Contact | null> {
    const keys: Prisma.contactWhereInput[] = [
      ...(email ? [{ email }] : []),
      ...(e164
        ? [{ phone: { is: { e164, owner_type: "CONTACT" as const } } }]
        : []),
    ];
    try {
      for (const key of keys) {
        const row = await prisma.contact.findFirst({
          where: { ...key, account_id: accountId, deleted_at: null },
          include,
        });
        if (row) return this.toEntity(row);
      }
      return null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  /**
   * The phone row of `e164`, for `contactId` (null: a contact being created).
   * A live contact that has it keeps it (409); a deleted one loses it.
   */
  private async takePhone(
    tx: Prisma.TransactionClient,
    accountId: string,
    contactId: string | null,
    phone: Phone,
  ): Promise<string> {
    const existing = await tx.phone.findUnique({
      where: {
        account_id_owner_type_e164: {
          account_id: accountId,
          owner_type: "CONTACT",
          e164: phone.e164,
        },
      },
      include: { contact: { select: { id: true, deleted_at: true } } },
    });
    if (!existing) {
      const created = await tx.phone.create({
        data: {
          account_id: accountId,
          owner_type: "CONTACT",
          e164: phone.e164,
          country_code: phone.callingCode,
          national_number: phone.nationalNumber,
        },
      });
      return created.id;
    }
    const holder = existing.contact;
    if (holder && holder.id !== contactId) {
      if (!holder.deleted_at) throw contactPhoneTaken();
      await tx.contact.update({
        where: { id_account_id: { id: holder.id, account_id: accountId } },
        data: { phone_id: null },
      });
    }
    return existing.id;
  }

  async create(data: CreateContactData): Promise<Contact> {
    try {
      return await prisma.$transaction(async (tx) => {
        const phoneId = data.phone
          ? await this.takePhone(tx, data.accountId, null, data.phone)
          : null;
        const { id } = await tx.contact.create({
          data: {
            account_id: data.accountId,
            name: data.name,
            name_source: data.nameSource,
            email: data.email,
            phone_id: phoneId,
            source: data.source,
          },
          select: { id: true },
        });
        await this.addTags(tx, data.accountId, id, data.tagIds);
        if (data.customFields)
          await replaceCustomFields(
            tx,
            { kind: "contact", accountId: data.accountId, id },
            data.customFields,
          );
        await appendAccountEvents(tx, {
          accountId: data.accountId,
          contactId: id,
          origin: data.origin,
          type: "contact.created",
          payload: { source: data.source },
        });
        return this.toEntity(
          await tx.contact.findUniqueOrThrow({ where: { id }, include }),
        );
      });
    } catch (error) {
      throw uniqueConflict(error) ?? mapPrismaError(error);
    }
  }

  private async addTags(
    tx: Prisma.TransactionClient,
    accountId: string,
    contactId: string,
    tagIds: string[],
  ): Promise<void> {
    if (tagIds.length === 0) return;
    await tx.contact_tag.createMany({
      data: tagIds.map((tagId) => ({
        account_id: accountId,
        contact_id: contactId,
        tag_id: tagId,
      })),
      skipDuplicates: true,
    });
  }

  async update(
    accountId: string,
    id: string,
    changes: ContactChanges,
    origin: ChangeOrigin,
  ): Promise<Contact | null> {
    try {
      return await prisma.$transaction(async (tx) => {
        // Locked: a delete cannot land between this read and the write.
        const [current] = await tx.$queryRaw<{ phone_id: string | null }[]>`
          SELECT phone_id FROM contact
          WHERE id = ${id} AND account_id = ${accountId} AND deleted_at IS NULL
          FOR UPDATE`;
        if (!current) return null;
        const read = async () =>
          this.toEntity(
            await tx.contact.findUniqueOrThrow({ where: { id }, include }),
          );
        const before = await read();

        let phoneId: string | null | undefined;
        if (changes.phone !== undefined) {
          phoneId = changes.phone
            ? await this.takePhone(tx, accountId, id, changes.phone)
            : null;
        }
        await tx.contact.update({
          where: { id_account_id: { id, account_id: accountId } },
          data: {
            name: changes.name,
            name_source: changes.nameSource,
            email: changes.email,
            phone_id: phoneId,
            avatar_ref: changes.avatarRef,
          },
        });
        // A number nobody has any more is not kept.
        if (
          phoneId !== undefined &&
          current.phone_id &&
          current.phone_id !== phoneId
        ) {
          await tx.phone.delete({ where: { id: current.phone_id } });
        }
        if (changes.tagIds) {
          await tx.contact_tag.deleteMany({
            where: {
              account_id: accountId,
              contact_id: id,
              tag_id: { notIn: changes.tagIds },
            },
          });
          await this.addTags(tx, accountId, id, changes.tagIds);
        }
        await this.addTags(tx, accountId, id, changes.addTagIds ?? []);
        const after = await read();
        await appendAccountEvents(
          tx,
          contactChangeFacts(before, after).map((fact) => ({
            accountId,
            contactId: id,
            origin,
            ...fact,
          })),
        );
        return after;
      });
    } catch (error) {
      throw uniqueConflict(error) ?? mapPrismaError(error);
    }
  }

  async softDelete(
    accountId: string,
    id: string,
    origin: ChangeOrigin,
  ): Promise<boolean> {
    return (await this.bulkDelete(accountId, [id], origin)) > 0;
  }

  /** Final: the contacts, their chats on every device and their deals (the
   *  trigger `contact_deals`) are deleted, and what the people send afterwards
   *  is dropped (`inbound_dropped`). */
  async bulkDelete(
    accountId: string,
    ids: string[],
    origin: ChangeOrigin,
  ): Promise<number> {
    try {
      return await inTransaction(async (tx) => {
        // Chats before contacts, each in the order of their ids, as the link
        // and the merges lock them. A cycle with a merge running at the same
        // time is still possible: Postgres detects it and `inTransaction`
        // runs this again.
        await tx.$executeRaw`
          SELECT 1 FROM chat
          WHERE account_id = ${accountId} AND contact_id = ANY(${ids}::text[])
            AND deleted_at IS NULL
          ORDER BY id
          FOR UPDATE`;
        const picked = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM contact
          WHERE id = ANY(${ids}::text[]) AND account_id = ${accountId}
            AND deleted_at IS NULL
          ORDER BY id
          FOR UPDATE`;
        if (picked.length === 0) return 0;
        const contactIds = picked.map(({ id }) => id);
        await appendDealsRemoved(tx, accountId, { contactIds }, origin);
        await tx.$executeRaw`
          UPDATE contact SET deleted_at = now(), updated_at = now()
          WHERE account_id = ${accountId} AND id = ANY(${contactIds}::text[])`;
        const chats = await tx.$queryRaw<
          (AssigneeColumns & {
            id: string;
            device_id: string;
            type: DeviceType;
            contact_id: string;
            is_notifier: boolean;
          })[]
        >`
          UPDATE chat SET deleted_at = now(), updated_at = now()
          WHERE account_id = ${accountId}
            AND contact_id = ANY(${contactIds}::text[])
            AND deleted_at IS NULL
          RETURNING id, device_id, type::text AS type, contact_id,
                    assignee_user_id, assignee_agent_id,
                    (SELECT d.is_notifier FROM device d WHERE d.id = device_id)
                      AS is_notifier`;
        await appendAccountEvents(
          tx,
          contactIds.map((contactId) => ({
            accountId,
            contactId,
            origin,
            type: "contact.deleted",
            payload: {},
          })),
        );
        await appendAccountEvents(
          tx,
          // The notifier's is no conversation of the account.
          chats
            .filter((chat) => !chat.is_notifier)
            .map((chat) => ({
              accountId,
              type: "chat.deleted",
              chatId: chat.id,
              contactId: chat.contact_id,
              assignee: assigneeTargetOf(chat),
              origin,
              payload: {
                chatId: chat.id,
                channel: chat.type,
                deviceId: chat.device_id,
                isGroup: false,
              },
            })),
        );
        return contactIds.length;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async bulkTag(
    accountId: string,
    ids: string[],
    action: ContactBulkTagAction,
    tagId: string,
    origin: ChangeOrigin,
  ): Promise<number> {
    try {
      return await prisma.$transaction(async (tx) => {
        const tag = await tx.tag.findFirst({
          where: { id: tagId, account_id: accountId },
          select: { id: true, label: true },
        });
        if (!tag) return 0;
        /** Only the contacts it changed: the others keep their history. */
        const log = (changed: { contact_id: string }[]) =>
          appendAccountEvents(
            tx,
            changed.map(({ contact_id }) => ({
              accountId,
              contactId: contact_id,
              origin,
              type: action === "addTag" ? "contact.tagged" : "contact.untagged",
              payload: { tags: [tag] },
            })),
          );
        if (action === "removeTag") {
          const untagged = await tx.$queryRaw<{ contact_id: string }[]>`
            DELETE FROM contact_tag t USING contact c
            WHERE t.account_id = ${accountId} AND t.tag_id = ${tagId}
              AND t.contact_id = ANY(${ids}::text[])
              AND c.id = t.contact_id AND c.deleted_at IS NULL
            RETURNING t.contact_id`;
          await log(untagged);
          return untagged.length;
        }
        const live = await tx.contact.findMany({
          where: { id: { in: ids }, account_id: accountId, deleted_at: null },
          select: { id: true },
        });
        await log(
          await tx.contact_tag.createManyAndReturn({
            data: live.map(({ id }) => ({
              account_id: accountId,
              contact_id: id,
              tag_id: tagId,
            })),
            skipDuplicates: true,
            select: { contact_id: true },
          }),
        );
        return live.length;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
