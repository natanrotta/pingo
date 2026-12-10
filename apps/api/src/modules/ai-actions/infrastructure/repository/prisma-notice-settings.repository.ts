import { injectable } from "tsyringe";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type { ai_notification_settings } from "@generated/prisma/client";
import { NoticeSettings } from "@modules/ai-actions/domain/entity/notice-settings.entity";
import type {
  INoticeSettingsRepository,
  NoticePreferences,
  NoticeVerification,
} from "@modules/ai-actions/domain/repository/notice-settings-repository.interface";

const toEntity = (row: ai_notification_settings): NoticeSettings =>
  new NoticeSettings({
    accountId: row.account_id,
    phone: row.phone,
    phoneVerifiedAt: row.phone_verified_at,
    userId: row.user_id,
    pendingPhone: row.pending_phone,
    verifyCodeHash: row.verify_code_hash,
    verifyExpiresAt: row.verify_expires_at,
    verifySentAt: row.verify_sent_at,
    verifyAttempts: row.verify_attempts,
    approvalsOn: row.approvals_on,
    handoffsOn: row.handoffs_on,
    body: row.body,
    yesWord: row.yes_word,
    noWord: row.no_word,
    replyCursor: row.reply_cursor,
  });

/** The account is the key of the row: every statement names it (R1). */
@injectable()
export class PrismaNoticeSettingsRepository implements INoticeSettingsRepository {
  async find(accountId: string): Promise<NoticeSettings | null> {
    try {
      const row = await prisma.ai_notification_settings.findUnique({
        where: { account_id: accountId },
      });
      return row && toEntity(row);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async savePreferences(
    accountId: string,
    preferences: NoticePreferences,
  ): Promise<NoticeSettings> {
    const data = {
      ...(preferences.approvalsOn !== undefined && {
        approvals_on: preferences.approvalsOn,
      }),
      ...(preferences.handoffsOn !== undefined && {
        handoffs_on: preferences.handoffsOn,
      }),
      ...(preferences.body !== undefined && { body: preferences.body }),
      ...(preferences.yesWord !== undefined && {
        yes_word: preferences.yesWord,
      }),
      ...(preferences.noWord !== undefined && { no_word: preferences.noWord }),
    };
    try {
      const row = await prisma.ai_notification_settings.upsert({
        where: { account_id: accountId },
        create: { account_id: accountId, ...data },
        update: data,
      });
      return toEntity(row);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async startVerification(
    accountId: string,
    verification: NoticeVerification,
  ): Promise<NoticeSettings> {
    const data = {
      pending_phone: verification.pendingPhone,
      verify_code_hash: verification.codeHash,
      verify_expires_at: verification.expiresAt,
      verify_sent_at: verification.sentAt,
      verify_attempts: 0,
    };
    try {
      const row = await prisma.ai_notification_settings.upsert({
        where: { account_id: accountId },
        create: { account_id: accountId, ...data },
        update: data,
      });
      return toEntity(row);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async countCodeAttempt(accountId: string): Promise<number> {
    try {
      const rows = await prisma.ai_notification_settings.updateManyAndReturn({
        where: { account_id: accountId },
        data: { verify_attempts: { increment: 1 } },
        select: { verify_attempts: true },
      });
      return rows[0]?.verify_attempts ?? 0;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async confirmPhone(
    accountId: string,
    { codeHash, userId, now }: { codeHash: string; userId: string; now: Date },
  ): Promise<boolean> {
    try {
      // One statement: the code is read and spent together, so it confirms once.
      const count = await prisma.$executeRaw`
        UPDATE ai_notification_settings
        SET phone = pending_phone, phone_verified_at = ${now}, user_id = ${userId},
            pending_phone = NULL, verify_code_hash = NULL,
            verify_expires_at = NULL, verify_attempts = 0, updated_at = ${now}
        WHERE account_id = ${accountId} AND verify_code_hash = ${codeHash}
          AND pending_phone IS NOT NULL AND verify_expires_at > ${now}`;
      return count > 0;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async moveReplyCursor(
    accountId: string,
    from: number,
    to: number,
  ): Promise<boolean> {
    try {
      const { count } = await prisma.ai_notification_settings.updateMany({
        where: { account_id: accountId, reply_cursor: from },
        data: { reply_cursor: to },
      });
      return count > 0;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async resetReplyCursor(accountId: string): Promise<void> {
    try {
      await prisma.ai_notification_settings.updateMany({
        where: { account_id: accountId },
        data: { reply_cursor: 0 },
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
