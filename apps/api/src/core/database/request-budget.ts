import { createHmac } from "node:crypto";
import { env } from "@core/config";
import type { Prisma } from "@generated/prisma/client";
import { ServiceUnavailableError, TooManyRequestsError } from "@shared/error";

type Purpose = "password" | "recovery" | "invitation";

export function budgetDigest(purpose: Purpose, identity: string) {
  return createHmac("sha256", env.JWT_SECRET)
    .update(
      "pingo:request-budget:" + purpose + ":" + identity.trim().toLowerCase(),
    )
    .digest("hex");
}

export async function consumeBudget(
  db: Pick<Prisma.TransactionClient, "$queryRaw">,
  purpose: Purpose,
  identity: string,
) {
  const digest = budgetDigest(purpose, identity);
  const budgets = {
    password: [env.RATE_LIMIT_PASSWORD_MAX, 900],
    recovery: [env.RATE_LIMIT_RECOVERY_MAX, 3600],
    invitation: [env.RATE_LIMIT_INVITATION_MAX, 3600],
  } as const satisfies Record<Purpose, readonly [number, number]>;
  const [limit, seconds] = budgets[purpose];

  // Single database clock and atomic update. Rejections never extend the window.
  const [row] = await db.$queryRaw<{ hits: number; wait: number }[]>`
    WITH expired AS (
      DELETE FROM request_budget WHERE digest IN (
        SELECT digest FROM request_budget WHERE expires_at <= statement_timestamp()
        AND digest <> ${digest} ORDER BY expires_at LIMIT 16 FOR UPDATE SKIP LOCKED
      )
    )
    INSERT INTO request_budget AS b(digest,hits,expires_at)
      VALUES (${digest},1,statement_timestamp()+make_interval(secs => ${seconds}::int))
    ON CONFLICT (digest) DO UPDATE SET
      hits = CASE WHEN b.expires_at <= statement_timestamp() THEN 1
                  ELSE LEAST(b.hits + 1, ${limit}::int + 1) END,
      expires_at = CASE WHEN b.expires_at <= statement_timestamp() THEN EXCLUDED.expires_at
                        ELSE b.expires_at END
    RETURNING hits, GREATEST(1,CEIL(EXTRACT(EPOCH FROM expires_at-clock_timestamp())))::int AS wait
  `.catch(() => {
    throw new ServiceUnavailableError("Quota unavailable", { retryAfter: 5 });
  });
  if (!row)
    throw new ServiceUnavailableError("Quota unavailable", { retryAfter: 5 });
  if (row.hits > limit)
    throw new TooManyRequestsError("Request limit exceeded", {
      retryAfter: Math.min(seconds, row.wait),
    });
}
