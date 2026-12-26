import { injectable } from "tsyringe";
import {
  EMAIL_RECIPIENT_STATUSES,
  type EmailCampaignCountsDTO,
  type EmailCampaignPauseReason,
  type EmailCampaignStatus,
  type ContactEmailDTO,
  type EmailRecipientEventDTO,
  type EmailRecipientEventType,
} from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { retryDeadlock } from "@core/database/transaction";
import { Prisma } from "@generated/prisma/client";
import { emailCampaignInvalidState } from "@modules/email-marketing/application/service/email-errors";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import { tellCampaigns } from "./campaign-events";
import { likeLiteral } from "@shared/util/search-terms";
import {
  EmailCampaign,
  emptyCampaignCounts,
  type EmailCampaignCopy,
} from "@modules/email-marketing/domain/entity/email-campaign.entity";
import { EmailRecipient } from "@modules/email-marketing/domain/entity/email-recipient.entity";
import {
  emptyCampaignTally,
  type EmailCampaignTally,
} from "@modules/email-marketing/domain/value-object/email-campaign-metrics";
import type {
  CreateEmailCampaignData,
  EmailCampaignChanges,
  EmailCampaignTransition,
  IEmailCampaignsRepository,
  RecipientData,
  RecipientPageQuery,
} from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";

const include = {
  template: { select: { name: true, deleted_at: true } },
} satisfies Prisma.email_campaignInclude;

type CampaignRow = Prisma.email_campaignGetPayload<{ include: typeof include }>;

/** Rows a statement inserts at once: well under Postgres' 65 535 binds. */
const INSERT_CHUNK = 1000;
/** A campaign's audience is up to 10 000 rows: its transaction may take a
 *  while. */
const WRITE_TX = { maxWait: 10_000, timeout: 60_000 } as const;

const copyColumns = (copy: EmailCampaignCopy | null) => ({
  subject: copy?.subject ?? null,
  html: copy?.html ?? null,
});

@injectable()
export class PrismaEmailCampaignsRepository implements IEmailCampaignsRepository {
  private toEntity(
    row: CampaignRow,
    counts = emptyCampaignCounts(),
    tally = emptyCampaignTally(),
  ): EmailCampaign {
    return new EmailCampaign({
      id: row.id,
      accountId: row.account_id,
      name: row.name,
      templateId: row.template_id,
      templateName: row.template.name,
      templateDeleted: row.template.deleted_at !== null,
      copy:
        row.subject !== null && row.html !== null
          ? {
              subject: row.subject,
              html: row.html,
            }
          : null,
      status: row.status,
      pausedReason: row.paused_reason as EmailCampaignPauseReason | null,
      scheduledAt: row.scheduled_at,
      startedAt: row.started_at,
      completedAt: row.completed_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      counts,
      tally,
    });
  }

  /** Each campaign with the count of its recipients by status and by the
   *  dates they reached: one aggregate over its rows (`campaign_id, id`). */
  private async withCounts(
    accountId: string,
    rows: CampaignRow[],
  ): Promise<EmailCampaign[]> {
    if (rows.length === 0) return [];
    const tallies = await campaignTallies(
      accountId,
      rows.map((row) => row.id),
    );
    return rows.map((row) => {
      const tally = tallies.get(row.id);
      return this.toEntity(row, tally?.counts, tally?.tally);
    });
  }

  private async insertRecipients(
    tx: Prisma.TransactionClient,
    accountId: string,
    campaignId: string,
    recipients: RecipientData[],
  ): Promise<void> {
    for (let at = 0; at < recipients.length; at += INSERT_CHUNK) {
      await tx.email_campaign_recipient.createMany({
        data: recipients.slice(at, at + INSERT_CHUNK).map((recipient) => ({
          account_id: accountId,
          campaign_id: campaignId,
          contact_id: recipient.contactId,
          email: recipient.email,
        })),
      });
    }
  }

  async list(
    accountId: string,
    filter: { status?: EmailCampaignStatus },
    limit: number,
  ): Promise<EmailCampaign[]> {
    try {
      const rows = await prisma.email_campaign.findMany({
        where: { account_id: accountId, status: filter.status },
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        take: limit,
        include,
      });
      return await this.withCounts(accountId, rows);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listStartedBetween(
    accountId: string,
    { from, to }: { from: Date; to: Date },
    limit: number,
  ): Promise<EmailCampaign[]> {
    try {
      const rows = await prisma.email_campaign.findMany({
        where: { account_id: accountId, started_at: { gte: from, lt: to } },
        orderBy: [{ started_at: "desc" }, { id: "desc" }],
        take: limit,
        include,
      });
      return await this.withCounts(accountId, rows);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findById(accountId: string, id: string): Promise<EmailCampaign | null> {
    try {
      const row = await prisma.email_campaign.findFirst({
        where: { id, account_id: accountId },
        include,
      });
      return row
        ? ((await this.withCounts(accountId, [row]))[0] ?? null)
        : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async create(
    accountId: string,
    data: CreateEmailCampaignData,
  ): Promise<EmailCampaign> {
    let id: string;
    try {
      id = await retryDeadlock(() =>
        prisma.$transaction(async (tx) => {
          const row = await tx.email_campaign.create({
            data: {
              account_id: accountId,
              name: data.name,
              template_id: data.templateId,
              ...copyColumns(data.copy),
              status: data.status,
              scheduled_at: data.scheduledAt,
              started_at: data.startedAt,
            },
          });
          await this.insertRecipients(tx, accountId, row.id, data.recipients);
          if (data.status === "SENDING") {
            await tellCampaigns(
              tx,
              accountId,
              [row],
              { to: "started", resumed: false },
              data.origin,
            );
          }
          return row.id;
        }, WRITE_TX),
      );
    } catch (error) {
      throw mapPrismaError(error);
    }
    const created = await this.findById(accountId, id);
    if (!created) throw emailCampaignInvalidState("CANCELED");
    return created;
  }

  async update(
    accountId: string,
    id: string,
    statuses: EmailCampaignStatus[],
    changes: EmailCampaignChanges,
  ): Promise<EmailCampaign | null> {
    try {
      const updated = await retryDeadlock(() =>
        prisma.$transaction(async (tx) => {
          const [row] = await tx.email_campaign.updateManyAndReturn({
            where: { id, account_id: accountId, status: { in: statuses } },
            data: {
              name: changes.name,
              template_id: changes.templateId,
              ...(changes.copy ? copyColumns(changes.copy) : {}),
            },
          });
          if (!row) return false;
          if (changes.recipients) {
            await tx.email_campaign_recipient.deleteMany({
              where: { campaign_id: id, account_id: accountId },
            });
            await this.insertRecipients(tx, accountId, id, changes.recipients);
          }
          return true;
        }, WRITE_TX),
      );
      if (!updated) return null;
    } catch (error) {
      throw mapPrismaError(error);
    }
    return this.findById(accountId, id);
  }

  async transition(
    accountId: string,
    id: string,
    t: EmailCampaignTransition,
  ): Promise<boolean> {
    try {
      return await prisma.$transaction(async (tx) => {
        const moved = await tx.email_campaign.updateManyAndReturn({
          where: { id, account_id: accountId, status: { in: t.from } },
          data: {
            status: t.to,
            ...(t.copy !== undefined ? copyColumns(t.copy) : {}),
            scheduled_at: t.scheduledAt,
            started_at: t.startedAt,
            completed_at: t.completedAt,
            paused_reason: t.pausedReason,
          },
          select: { id: true, name: true },
        });
        if (t.to === "SENDING") {
          await tellCampaigns(
            tx,
            accountId,
            moved,
            // One paused before its time starts only now.
            { to: "started", resumed: t.startedAt === undefined },
            t.origin,
          );
        }
        if (t.to === "PAUSED" && t.pausedReason) {
          await tellCampaigns(
            tx,
            accountId,
            moved,
            { to: "paused", reason: t.pausedReason },
            t.origin,
          );
        }
        return moved.length > 0;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async cancel(
    accountId: string,
    id: string,
    from: EmailCampaignStatus[],
  ): Promise<boolean> {
    try {
      return await retryDeadlock(() =>
        prisma.$transaction(async (tx) => {
          const { count } = await tx.email_campaign.updateMany({
            where: { id, account_id: accountId, status: { in: from } },
            data: { status: "CANCELED", scheduled_at: null },
          });
          if (count === 0) return false;
          await tx.email_campaign_recipient.updateMany({
            where: {
              campaign_id: id,
              account_id: accountId,
              status: { in: ["QUEUED", "SENDING"] },
            },
            data: { status: "SKIPPED", error: "canceled" },
          });
          return true;
        }, WRITE_TX),
      );
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async countOpen(accountId: string): Promise<number> {
    try {
      return await prisma.email_campaign.count({
        where: {
          account_id: accountId,
          status: { in: ["DRAFT", "SCHEDULED", "SENDING", "PAUSED"] },
        },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listRecipients(
    accountId: string,
    campaignId: string,
    query: RecipientPageQuery,
  ): Promise<{ recipients: EmailRecipient[]; next: string | null }> {
    try {
      const rows = await prisma.email_campaign_recipient.findMany({
        where: {
          account_id: accountId,
          campaign_id: campaignId,
          status: query.status,
          ...(query.event ? { events: { some: { type: query.event } } } : {}),
          ...(query.after ? { id: { gt: query.after } } : {}),
          // The name through the recipient's own relation (the same account
          // by its composite key): one keyset query, where resolving the
          // matching contacts through `IEmailAudience` first would cap them.
          // A deleted contact shows no name, so it is not searched by one.
          // `contains` would take `%` and `_` as wildcards: `likeLiteral`.
          ...(query.search
            ? {
                OR: [
                  {
                    email: {
                      contains: likeLiteral(query.search),
                      mode: "insensitive",
                    },
                  },
                  {
                    contact: {
                      deleted_at: null,
                      name: {
                        contains: likeLiteral(query.search),
                        mode: "insensitive",
                      },
                    },
                  },
                ],
              }
            : {}),
        },
        orderBy: { id: "asc" },
        // One more row tells whether there is another page.
        take: query.limit + 1,
      });
      const page = rows.slice(0, query.limit);
      const events = query.event
        ? await eventsOf(
            accountId,
            page.map((row) => row.id),
            query.event,
          )
        : new Map<string, EmailRecipientEventDTO[]>();
      return {
        recipients: page.map(
          (row) =>
            new EmailRecipient({
              id: row.id,
              campaignId: row.campaign_id,
              contactId: row.contact_id,
              email: row.email,
              status: row.status,
              error: row.error,
              sentAt: row.sent_at,
              deliveredAt: row.delivered_at,
              openedAt: row.opened_at,
              clickedAt: row.clicked_at,
              event: events.get(row.id)?.[0] ?? null,
            }),
        ),
        next: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
      };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async recipientContactIds(
    accountId: string,
    campaignId: string,
  ): Promise<string[]> {
    try {
      const rows = await prisma.email_campaign_recipient.findMany({
        where: {
          account_id: accountId,
          campaign_id: campaignId,
          status: "QUEUED",
        },
        select: { contact_id: true },
      });
      return rows.map(({ contact_id }) => contact_id);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listByContact(
    accountId: string,
    contactId: string,
    limit: number,
  ): Promise<ContactEmailDTO[]> {
    try {
      const rows = await prisma.$queryRaw<ContactEmailRow[]>`
        WITH RECURSIVE person AS (
          SELECT id FROM contact
          WHERE id = ${contactId} AND account_id = ${accountId}
          UNION
          SELECT c.id FROM contact c
          JOIN person ON c.merged_into_id = person.id
          WHERE c.account_id = ${accountId})
        SELECT r.id, r.campaign_id AS "campaignId", c.name AS "campaignName",
          c.subject, r.email, r.status, r.error, r.sent_at AS "sentAt",
          ARRAY(SELECT e.link FROM email_recipient_event e
            WHERE e.recipient_id = r.id AND e.type = 'CLICKED'
              AND e.link IS NOT NULL
            GROUP BY e.link ORDER BY max(e.occurred_at) DESC
            LIMIT ${MAX_LINKS}) AS links
        FROM email_campaign_recipient r
        JOIN email_campaign c ON c.id = r.campaign_id
        WHERE r.account_id = ${accountId} AND r.sent_at IS NOT NULL
          AND r.contact_id IN (SELECT id FROM person)
        ORDER BY r.sent_at DESC, r.id DESC
        LIMIT ${limit}`;
      const events = await eventsOf(
        accountId,
        rows.map((row) => row.id),
      );
      return rows.map((row) => ({
        ...row,
        sentAt: row.sentAt.toISOString(),
        events: events.get(row.id) ?? [],
      }));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async pauseAll(
    accountId: string,
    from: EmailCampaignStatus[],
    reason: EmailCampaignPauseReason,
    origin?: ChangeOrigin,
  ): Promise<number> {
    try {
      return await prisma.$transaction(async (tx) => {
        const paused = await tx.email_campaign.updateManyAndReturn({
          where: { account_id: accountId, status: { in: from } },
          data: { status: "PAUSED", paused_reason: reason },
          select: { id: true, name: true },
        });
        await tellCampaigns(
          tx,
          accountId,
          paused,
          { to: "paused", reason },
          origin,
        );
        return paused.length;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async countSentSince(accountId: string, since: Date): Promise<number> {
    return countSent(accountId, since);
  }
}

type ContactEmailRow = Omit<ContactEmailDTO, "sentAt" | "events"> & {
  sentAt: Date;
};

/** The addresses clicked in one e-mail that a contact's list shows. */
const MAX_LINKS = 10;

interface EventRow {
  recipientId: string;
  type: EmailRecipientEventType;
  count: number;
  firstAt: Date;
  lastAt: Date;
}

/** What happened to each recipient, and how many times: the opens the clicks
 *  tell of count, together, only where there is no other. */
async function eventsOf(
  accountId: string,
  recipientIds: string[],
  type?: EmailRecipientEventType,
): Promise<Map<string, EmailRecipientEventDTO[]>> {
  const found = new Map<string, EmailRecipientEventDTO[]>();
  if (recipientIds.length === 0) return found;
  const rows = await prisma.$queryRaw<EventRow[]>`
    SELECT recipient_id AS "recipientId", type,
      GREATEST(1, count(*) FILTER (WHERE NOT implied))::int AS count,
      COALESCE(min(occurred_at) FILTER (WHERE NOT implied), min(occurred_at)) AS "firstAt",
      COALESCE(max(occurred_at) FILTER (WHERE NOT implied), max(occurred_at)) AS "lastAt"
    FROM email_recipient_event
    WHERE account_id = ${accountId}
      AND recipient_id = ANY(${recipientIds}::text[])
      ${type ? Prisma.sql`AND type = ${type}` : Prisma.empty}
    GROUP BY recipient_id, type
    ORDER BY min(occurred_at), type`;
  for (const { recipientId, firstAt, lastAt, ...event } of rows) {
    found.set(recipientId, [
      ...(found.get(recipientId) ?? []),
      {
        ...event,
        firstAt: firstAt.toISOString(),
        lastAt: lastAt.toISOString(),
      },
    ]);
  }
  return found;
}

/** E-mails of the account's campaigns sent since `since`, or in flight since
 *  then (a row a dead round left in SENDING does not spend every later day). */
export async function countSent(
  accountId: string,
  since: Date,
): Promise<number> {
  try {
    return await prisma.email_campaign_recipient.count({
      where: {
        account_id: accountId,
        OR: [
          { sent_at: { gte: since } },
          { status: "SENDING", updated_at: { gte: since } },
        ],
      },
    });
  } catch (error) {
    throw mapPrismaError(error);
  }
}

/** One aggregate row of a campaign's recipients. */
type TallyRow = {
  campaign_id: string;
  total: bigint;
  sent: bigint;
  delivered: bigint;
  opened: bigint;
  clicked: bigint;
  unsubscribed: bigint;
  last_activity_at: Date | null;
} & Record<`status_${string}`, bigint>;

/** `count(*) FILTER (WHERE status = '<S>') AS "status_<S>"` for each status:
 *  built from the enum's constants only. */
const STATUS_COUNTS = Prisma.raw(
  EMAIL_RECIPIENT_STATUSES.map(
    (status) =>
      `count(*) FILTER (WHERE status = '${status}') AS "status_${status}"`,
  ).join(", "),
);

/**
 * The counts and the funnel of each campaign, in ONE statement: by status
 * (one per row) and by date reached (sent, delivered, opened, clicked,
 * unsubscribed), plus the newest change. Exported for the DB spec.
 */
export async function campaignTallies(
  accountId: string,
  campaignIds: string[],
): Promise<
  Map<string, { counts: EmailCampaignCountsDTO; tally: EmailCampaignTally }>
> {
  const rows = await prisma.$queryRaw<TallyRow[]>`
    SELECT campaign_id,
      count(*) AS total,
      ${STATUS_COUNTS},
      count(*) FILTER (WHERE sent_at IS NOT NULL) AS sent,
      count(*) FILTER (WHERE delivered_at IS NOT NULL) AS delivered,
      count(*) FILTER (WHERE opened_at IS NOT NULL) AS opened,
      count(*) FILTER (WHERE clicked_at IS NOT NULL) AS clicked,
      count(*) FILTER (WHERE unsubscribed_at IS NOT NULL) AS unsubscribed,
      max(updated_at) AS last_activity_at
    FROM email_campaign_recipient
    WHERE account_id = ${accountId}
      AND campaign_id IN (${Prisma.join(campaignIds)})
    GROUP BY campaign_id`;
  return new Map(
    rows.map((row) => {
      const counts = emptyCampaignCounts();
      for (const status of EMAIL_RECIPIENT_STATUSES) {
        counts[status] = Number(row[`status_${status}`] ?? 0);
      }
      counts.total = Number(row.total);
      return [
        row.campaign_id,
        {
          counts,
          tally: {
            sent: Number(row.sent),
            delivered: Number(row.delivered),
            opened: Number(row.opened),
            clicked: Number(row.clicked),
            unsubscribed: Number(row.unsubscribed),
            lastActivityAt: row.last_activity_at,
          },
        },
      ];
    }),
  );
}
