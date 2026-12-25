import { randomUUID } from "node:crypto";
import { noTestDatabase } from "@test/database";
import { mockLoggerProvider } from "@test/mocks";
import { PgBossJobQueue } from "./pg-boss-job-queue";

it.skipIf(noTestDatabase)(
  "recovers queued work after a restart and reserves capacity for a second account",
  async () => {
    const logger = mockLoggerProvider();
    const producer = new PgBossJobQueue(logger);
    const worker = new PgBossJobQueue(logger);
    const name = "test-" + randomUUID();
    let release!: () => void;
    const block = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started: string[] = [];
    try {
      const send = (accountId: string, key: string) =>
        producer.enqueue(name, { accountId, key }, { key });
      for (let n = 0; n < 100; n++) await send("a", "job-" + n);
      await send("a", "job-0");
      await send("b", "other");
      await producer.stop();
      await worker.work<{ key: string; accountId: string }>(
        name,
        { concurrency: 2 },
        async (job) => {
          started.push(job.key);
          if (job.accountId === "a") await block;
        },
      );
      await vi.waitFor(
        () => {
          expect(started).toContain("other");
          expect(started).toHaveLength(2);
        },
        { timeout: 12000 },
      );
      expect(started.filter((k) => k !== "other")).toHaveLength(1);
      release();
      await vi.waitFor(() => expect(started).toHaveLength(101), {
        timeout: 15000,
      });
      expect(new Set(started).size).toBe(101);
    } finally {
      release();
      await producer.stop();
      await worker.stop();
      const { PgBoss } = await import("pg-boss");
      const cleanup = new PgBoss({
        connectionString: process.env["API_TEST_DATABASE_URL"]!,
      });
      await cleanup.start();
      try {
        await cleanup.deleteQueue(name);
      } finally {
        await cleanup.stop();
      }
    }
  },
  40000,
);

it.skipIf(noTestDatabase)(
  "bounds active work on two replicas and drains the backlog after saturation",
  async () => {
    const name = "test-" + randomUUID();
    const replicas = [0, 1].map(() => new PgBossJobQueue(mockLoggerProvider()));
    const seen: number[] = [];
    const active = [0, 0];
    const peak = [0, 0];
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    try {
      for (let id = 0; id < 32; id++) {
        await replicas[0]!.enqueue(
          name,
          { id, accountId: String(id % 8) },
          { key: String(id) },
        );
      }
      await Promise.all(
        replicas.map((worker, index) =>
          worker.work<{ id: number }>(
            name,
            { concurrency: 2 },
            async ({ id }) => {
              seen.push(id);
              active[index] = active[index]! + 1;
              peak[index] = Math.max(peak[index]!, active[index]!);
              await blocked;
              active[index] = active[index]! - 1;
            },
          ),
        ),
      );
      await vi.waitFor(() => expect(active).toEqual([2, 2]), {
        timeout: 12000,
      });
      expect(seen).toHaveLength(4);
      release();
      await vi.waitFor(() => expect(seen).toHaveLength(32), { timeout: 15000 });
      expect(peak).toEqual([2, 2]);
      expect(new Set(seen).size).toBe(32);
    } finally {
      release();
      await Promise.all(replicas.map((worker) => worker.stop()));
      const { PgBoss } = await import("pg-boss");
      const cleanup = new PgBoss({
        connectionString: process.env["API_TEST_DATABASE_URL"]!,
      });
      await cleanup.start();
      try {
        await cleanup.deleteQueue(name);
      } finally {
        await cleanup.stop();
      }
    }
  },
  40000,
);

it.skipIf(noTestDatabase)(
  "brings forward the job that waits only when it is asked for sooner",
  async () => {
    const queue = new PgBossJobQueue(mockLoggerProvider());
    const name = "test-" + randomUUID();
    const { PgBoss } = await import("pg-boss");
    const reader = new PgBoss({
      connectionString: process.env["API_TEST_DATABASE_URL"]!,
    });
    await reader.start();
    const HOUR = 3_600_000;
    const now = Date.now();
    const ask = (runAt?: Date) =>
      queue.enqueue(name, { a: 1 }, { key: "line", runAt });
    const waiting = async () => {
      const jobs = await reader.findJobs<object>(name, { key: "line" });
      expect(jobs).toHaveLength(1);
      return new Date(
        (jobs[0] as unknown as { startAfter: Date }).startAfter,
      ).getTime();
    };
    try {
      await ask(new Date(now + 2 * HOUR));
      await ask();
      await ask(new Date(now + 3 * HOUR));
      expect(await waiting()).toBe(now + 2 * HOUR);
      await ask(new Date(now + HOUR));
      expect(await waiting()).toBe(now + HOUR);
      await ask(new Date(now));
      expect(await waiting()).toBe(now);
    } finally {
      await queue.stop();
      try {
        await reader.deleteQueue(name);
      } finally {
        await reader.stop();
      }
    }
  },
  40000,
);
