import { injectable } from "tsyringe";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type {
  EmailSuppressionReason,
  IEmailSuppressionsRepository,
} from "@modules/email-marketing/domain/repository/email-suppressions-repository.interface";

/** Addresses per read: well under Postgres's bind-parameter limit. */
const CHUNK = 1000;

@injectable()
export class PrismaEmailSuppressionsRepository implements IEmailSuppressionsRepository {
  async findSuppressed(
    accountId: string,
    emails: string[],
  ): Promise<Set<string>> {
    const wanted = [...new Set(emails.map((email) => email.toLowerCase()))];
    const found = new Set<string>();
    try {
      // An audience is at most 10 000 contacts: a few bounded reads.
      for (let at = 0; at < wanted.length; at += CHUNK) {
        const rows = await prisma.email_suppression.findMany({
          where: {
            account_id: accountId,
            email: { in: wanted.slice(at, at + CHUNK) },
          },
          select: { email: true },
        });
        for (const row of rows) found.add(row.email);
      }
      return found;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async suppressInternal(
    accountId: string,
    email: string,
    reason: EmailSuppressionReason,
    sourceRecipientId: string | null,
  ): Promise<void> {
    try {
      // The first time stays: a second click changes nothing.
      await prisma.email_suppression.createMany({
        data: {
          account_id: accountId,
          email: email.toLowerCase(),
          reason,
          source_recipient_id: sourceRecipientId,
        },
        skipDuplicates: true,
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
