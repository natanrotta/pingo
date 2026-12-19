import { prisma } from "@core/database/prisma/prisma-client";
import {
  AppError,
  ServiceUnavailableError,
  TooManyRequestsError,
  BadRequestError,
} from "@shared/error";
import type {
  ChallengeSubject,
  LoginChallengeStore,
} from "../../domain/repository/login-challenge";

function unavailable(error: unknown): never {
  if (error instanceof AppError) throw error;
  throw new ServiceUnavailableError(
    "Login verification temporarily unavailable",
    { retryAfter: 5 },
  );
}

export class PrismaLoginChallenge implements LoginChallengeStore {
  async deliveryFailed(id: string, hash: string) {
    // Expire this exact send, keeping the cooldown and resend budget intact.
    await prisma.login_challenge.updateMany({
      where: { id, code_hash: hash, consumed_at: null },
      data: { expires_at: new Date() },
    });
  }
  async subject(id: string) {
    const row = await prisma.login_challenge
      .findUnique({
        where: { id },
        select: { user_id: true, token_version: true },
      })
      .catch(unavailable);
    return row && { userId: row.user_id, version: row.token_version };
  }
  async issue(
    { userId, version }: ChallengeSubject,
    id: string,
    hash: string,
    resend: boolean,
  ) {
    return prisma
      .$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "user" WHERE id=${userId} FOR UPDATE`;
        const now = Date.now();
        const last = await tx.login_challenge.findFirst({
          where: {
            user_id: userId,
            token_version: version,
            created_at: { gt: new Date(now - 900000) },
          },
          orderBy: { sent_at: "desc" },
        });
        if (
          last &&
          (last.sends >= 3 ||
            last.attempts >= 5 ||
            now - last.sent_at.getTime() < 60000)
        )
          throw new TooManyRequestsError(
            "Please wait before requesting another code",
            {
              retryAfter: Math.max(
                1,
                Math.ceil(
                  ((last.sends >= 3 || last.attempts >= 5
                    ? last.created_at.getTime() + 900000
                    : last.sent_at.getTime() + 60000) -
                    now) /
                    1000,
                ),
              ),
            },
          );
        if (resend && (!last || last.id !== id || last.consumed_at))
          throw new BadRequestError("Invalid login challenge");
        const created = last?.created_at ?? new Date(now);
        const data = {
          code_hash: hash,
          sent_at: new Date(now),
          expires_at: new Date(
            Math.min(created.getTime() + 900000, now + 600000),
          ),
          sends: (last?.sends ?? 0) + 1,
        };
        if (resend)
          await tx.login_challenge.update({
            where: { id, consumed_at: null },
            data,
          });
        else {
          await tx.login_challenge.updateMany({
            where: { user_id: userId, consumed_at: null },
            data: { consumed_at: new Date(now) },
          });
          await tx.login_challenge.create({
            data: {
              ...data,
              id,
              user_id: userId,
              token_version: version,
              created_at: created,
              attempts: last?.attempts ?? 0,
            },
          });
        }
        return data.expires_at;
      })
      .catch(unavailable);
  }
  async consume(id: string, hash: string) {
    const [row] = await prisma.$queryRaw<
      { userId: string; version: number; valid: boolean }[]
    >`
 UPDATE login_challenge SET
 attempts=attempts+CASE WHEN code_hash=${hash} THEN 0 ELSE 1 END,
 consumed_at=CASE WHEN code_hash=${hash} OR attempts>=4 THEN clock_timestamp() ELSE NULL END
 WHERE id=${id} AND consumed_at IS NULL AND attempts<5 AND expires_at>clock_timestamp()
 RETURNING user_id AS "userId", token_version AS version, code_hash=${hash} AS valid`.catch(
      unavailable,
    );
    return row?.valid ? { userId: row.userId, version: row.version } : null;
  }
}
