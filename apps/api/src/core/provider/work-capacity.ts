import { Pool, type PoolClient } from "pg";
import { logger } from "@core/http/logger";
import { env } from "@core/config";
import { ServiceUnavailableError, TooManyRequestsError } from "@shared/error";
import type { WorkClass, WorkCapacity } from "@shared/provider/work-capacity";

// Isolated connections keep a saturated admission pool from holding the
// Prisma connections needed to complete the admitted work.
export class PostgresWorkCapacity implements WorkCapacity {
  private readonly pool = new Pool({
    connectionString: env.DATABASE_URL,
    max: env.WORK_CAPACITY_POOL_MAX,
    query_timeout: 800,
    connectionTimeoutMillis: 800,
    idleTimeoutMillis: 5000,
    allowExitOnIdle: true,
  });
  private readonly limits = {
    imports: env.CONCURRENT_IMPORTS,
    exports: env.CONCURRENT_EXPORTS,
    reports: env.CONCURRENT_REPORTS,
  };
  constructor() {
    // pg discards disconnected idle clients before emitting this event.
    this.pool.on("error", () =>
      logger.warn(
        { service: "work-capacity" },
        "Idle capacity connection lost",
      ),
    );
  }
  async run<T>(
    accountId: string,
    kind: WorkClass,
    work: () => Promise<T>,
  ): Promise<T> {
    let client: PoolClient | undefined;
    let admitted = false;
    let lost = false;
    const disconnected = () => {
      lost = true;
      logger.warn(
        { service: "work-capacity", kind },
        "Active work lock connection lost",
      );
    };
    try {
      client = await this.pool.connect();
      client.on("error", disconnected);
      await client.query("BEGIN");
      // A transaction-scoped advisory lock releases on rollback or disconnect.
      for (let slot = 0; slot < this.limits[kind]; slot++) {
        const { rows } = await client.query<{ ok: boolean }>(
          "SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS ok",
          ["pingo:capacity:" + kind + ":" + accountId + ":" + slot],
        );
        if (rows[0]?.ok) {
          admitted = true;
          break;
        }
      }
    } catch {
      client?.off("error", disconnected);
      client?.release(true);
      throw new ServiceUnavailableError("Capacity unavailable", {
        retryAfter: 5,
      });
    }
    try {
      if (!admitted)
        throw new TooManyRequestsError("Account capacity reached", {
          retryAfter: 5,
        });
      return await work();
    } finally {
      // Do not turn a completed write into a retry if cleanup loses its socket.
      const discard = await client.query("ROLLBACK").then(
        () => false,
        () => true,
      );
      client.off("error", disconnected);
      client.release(discard || lost);
    }
  }
  close() {
    return this.pool.end();
  }
}
export const workCapacity = new PostgresWorkCapacity();
