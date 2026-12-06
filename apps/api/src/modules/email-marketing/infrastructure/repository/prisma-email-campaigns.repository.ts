import { injectable } from "tsyringe";
import {
  EMAIL_AB_LABELS,
  EMAIL_RECIPIENT_STATUSES,
  type EmailAbLabel,
  type EmailCampaignCountsDTO,
  type EmailCampaignPauseReason,
  type EmailCampaignStatus,
} from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { retryDeadlock } from "@core/database/transaction";
import { Prisma } from "@generated/prisma/client";
import {
  emailAbContactConflict,
  emailAbTestFull,
  emailCampaignInvalidState,
} from "@modules/email-marketing/application/service/email-errors";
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
  AbTaken,
  CreateEmailCampaignData,
  EmailCampaignChanges,
  EmailCampaignTransition,
  IEmailCampaignsRepository,
  RecipientData,
  RecipientPageQuery,
} from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import { AppError } from "@shared/error";

const include = {
  template: { select: { name: true, deleted_at: true } },
} satisfies Prisma.email_campaignInclude;

type CampaignRow = Prisma.email_campaignGetPayload<{ include: typeof include }>;

/** Rows a statement inserts at once: well under Postgres' 65 535 binds. */
const INSERT_CHUNK = 1000;
/** A campaign's audience is up to 10 000 rows: its transaction may take a
 *  while. */
const WRITE_TX = { maxWait: 10_000, timeout: 60_000 } as const;

/** A P2002 of the partial index `email_campaign_recipient_ab_key`. With the
 *  driver adapter, `meta` names the index or its columns, depending on the
 *  path: either is read (the other unique key is `(campaign_id,
 *  contact_id)`, which never has `ab_group_id`). The DB spec proves it. */
const isAbConflict = (error: unknown): boolean => {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== "P2002"
  ) {
    return false;
  }
  const meta = JSON.stringify(error.meta ?? {});
  return (
    meta.includes("email_campaign_recipient_ab_key") ||
    meta.includes("ab_group_id")
  );
};

const copyColumns = (copy: EmailCampaignCopy | null) => ({
  subject: copy?.subject ?? null,
  preheader: copy?.preheader ?? null,
  cta_url: copy?.ctaUrl ?? null,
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
        row.subject !== null && row.cta_url !== null && row.html !== null
          ? {
              subject: row.subject,
              preheader: row.preheader,
              ctaUrl: row.cta_url,
              html: row.html,
            }
          : null,
      abTest:
        row.ab_group_id && row.ab_group_name && row.ab_label
          ? {
              id: row.ab_group_id,
              name: row.ab_group_name,
              label: row.ab_label as EmailAbLabel,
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
    abGroupId: string | null,
    recipients: RecipientData[],
  ): Promise<void> {
    for (let at = 0; at < recipients.length; at += INSERT_CHUNK) {
      await tx.email_campaign_recipient.createMany({
        data: recipients.slice(at, at + INSERT_CHUNK).map((recipient) => ({
          account_id: accountId,
          campaign_id: campaignId,
          contact_id: recipient.contactId,
          ab_group_id: abGroupId,
          email: recipient.email,
        })),
      });
    }
  }

  /** The 409 with how many contacts of `recipients` the test already has
   *  elsewhere, when the database refused them. */
  private async conflictOf(
    error: unknown,
    accountId: string,
    abGroupId: string | null,
    recipients: RecipientData[],
    except: string[],
  ): Promise<unknown> {
    if (error instanceof AppError) return error;
    if (!isAbConflict(error) || !abGroupId) return mapPrismaError(error);
    const taken = await this.findTaken(
      accountId,
      abGroupId,
      recipients.map((r) => r.contactId),
      except,
    );
    return emailAbContactConflict(Math.max(taken.length, 1));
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

  async findVariations(
    accountId: string,
    abTestId: string,
  ): Promise<EmailCampaign[]> {
    try {
      const rows = await prisma.email_campaign.findMany({
        where: { account_id: accountId, ab_group_id: abTestId },
        orderBy: { ab_label: "asc" },
        include,
      });
      return await this.withCounts(accountId, rows);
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
          let label: EmailAbLabel | null = null;
          if (data.abTest) {
            // Two variations created together take different letters.
            await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(
              hashtext(${`email-ab:${data.abTest.id}`}))) AS locked`;
            const used = await tx.email_campaign.findMany({
              where: { account_id: accountId, ab_group_id: data.abTest.id },
              select: { ab_label: true },
            });
            label =
              EMAIL_AB_LABELS.find(
                (letter) => !used.some((row) => row.ab_label === letter),
              ) ?? null;
            if (!label) throw emailAbTestFull();
          }
          const row = await tx.email_campaign.create({
            data: {
              account_id: accountId,
              name: data.name,
              template_id: data.templateId,
              ...copyColumns(data.copy),
              ab_group_id: data.abTest?.id ?? null,
              ab_group_name: data.abTest?.name ?? null,
              ab_label: label,
              status: data.status,
              scheduled_at: data.scheduledAt,
              started_at: data.startedAt,
            },
          });
          await this.insertRecipients(
            tx,
            accountId,
            row.id,
            data.abTest?.id ?? null,
            data.recipients,
          );
          return row.id;
        }, WRITE_TX),
      );
    } catch (error) {
      throw await this.conflictOf(
        error,
        accountId,
        data.abTest?.id ?? null,
        data.recipients,
        [],
      );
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
    let abGroupId: string | null = null;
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
          abGroupId = row.ab_group_id;
          if (changes.recipients) {
            await tx.email_campaign_recipient.deleteMany({
              where: { campaign_id: id, account_id: accountId },
            });
            await this.insertRecipients(
              tx,
              accountId,
              id,
              row.ab_group_id,
              changes.recipients,
            );
          }
          return true;
        }, WRITE_TX),
      );
      if (!updated) return null;
    } catch (error) {
      throw await this.conflictOf(
        error,
        accountId,
        abGroupId,
        changes.recipients ?? [],
        [id],
      );
    }
    return this.findById(accountId, id);
  }

  async transition(
    accountId: string,
    id: string,
    t: EmailCampaignTransition,
  ): Promise<boolean> {
    try {
      const { count } = await prisma.email_campaign.updateMany({
        where: { id, account_id: accountId, status: { in: t.from } },
        data: {
          status: t.to,
          ...(t.copy !== undefined ? copyColumns(t.copy) : {}),
          scheduled_at: t.scheduledAt,
          started_at: t.startedAt,
          completed_at: t.completedAt,
          paused_reason: t.pausedReason,
        },
      });
      return count > 0;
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
          // Never sent: the contact is free for the test's other variations.
          await tx.email_campaign_recipient.updateMany({
            where: { campaign_id: id, account_id: accountId, status: "QUEUED" },
            data: { status: "SKIPPED", error: "canceled", ab_group_id: null },
          });
          // In flight: it may have left, so the contact stays held.
          await tx.email_campaign_recipient.updateMany({
            where: {
              campaign_id: id,
              account_id: accountId,
              status: "SENDING",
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

  async rescheduleTest(
    accountId: string,
    abTestId: string,
    scheduledAt: Date,
  ): Promise<number> {
    try {
      const { count } = await prisma.email_campaign.updateMany({
        where: {
          account_id: accountId,
          ab_group_id: abTestId,
          status: "SCHEDULED",
        },
        data: { scheduled_at: scheduledAt },
      });
      return count;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async replaceTestAudiences(
    accountId: string,
    audiences: Map<string, RecipientData[]>,
  ): Promise<void> {
    const ids = [...audiences.keys()];
    let abGroupId: string | null = null;
    try {
      await retryDeadlock(() =>
        prisma.$transaction(async (tx) => {
          // Locked in the order of their ids, as every writer of several.
          const drafts = await tx.$queryRaw<
            { id: string; ab_group_id: string | null }[]
          >`
            SELECT id, ab_group_id FROM email_campaign
            WHERE account_id = ${accountId} AND id = ANY(${ids}::text[])
              AND status = 'DRAFT'
            ORDER BY id
            FOR UPDATE`;
          if (drafts.length !== ids.length) {
            throw emailCampaignInvalidState("SENDING");
          }
          abGroupId = drafts[0]?.ab_group_id ?? null;
          await tx.email_campaign_recipient.deleteMany({
            where: { account_id: accountId, campaign_id: { in: ids } },
          });
          for (const draft of drafts) {
            await this.insertRecipients(
              tx,
              accountId,
              draft.id,
              draft.ab_group_id,
              audiences.get(draft.id) ?? [],
            );
          }
        }, WRITE_TX),
      );
    } catch (error) {
      throw await this.conflictOf(
        error,
        accountId,
        abGroupId,
        [...audiences.values()].flat(),
        ids,
      );
    }
  }

  async renameTest(
    accountId: string,
    abTestId: string,
    name: string,
  ): Promise<number> {
    try {
      const { count } = await prisma.email_campaign.updateMany({
        where: { account_id: accountId, ab_group_id: abTestId },
        data: { ab_group_name: name },
      });
      return count;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findTaken(
    accountId: string,
    abTestId: string,
    contactIds: string[],
    except: string[],
  ): Promise<AbTaken[]> {
    if (contactIds.length === 0) return [];
    try {
      const rows = await prisma.$queryRaw<AbTaken[]>`
        SELECT r.contact_id AS "contactId", c.ab_label AS label
        FROM email_campaign_recipient r
        JOIN email_campaign c ON c.id = r.campaign_id
        WHERE r.account_id = ${accountId}
          AND r.ab_group_id = ${abTestId}
          AND r.contact_id = ANY(${contactIds}::text[])
          AND NOT (r.campaign_id = ANY(${except}::text[]))`;
      return rows;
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
          ...(query.engaged === "opened" ? { opened_at: { not: null } } : {}),
          ...(query.engaged === "clicked" ? { clicked_at: { not: null } } : {}),
          ...(query.after ? { id: { gt: query.after } } : {}),
        },
        orderBy: { id: "asc" },
        // One more row tells whether there is another page.
        take: query.limit + 1,
      });
      const page = rows.slice(0, query.limit);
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
            }),
        ),
        next: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
      };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async pauseAll(
    accountId: string,
    from: EmailCampaignStatus[],
    reason: EmailCampaignPauseReason,
  ): Promise<number> {
    try {
      const { count } = await prisma.email_campaign.updateMany({
        where: { account_id: accountId, status: { in: from } },
        data: { status: "PAUSED", paused_reason: reason },
      });
      return count;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async countSentSince(accountId: string, since: Date): Promise<number> {
    return countSent(accountId, since);
  }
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
