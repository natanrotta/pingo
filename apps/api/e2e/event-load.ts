// Synthetic local exercise only. Use a fresh, migrated pingo_load database.
import "reflect-metadata";
import { startTraffic } from "./traffic";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { container, DI_TOKENS } from "@core/container";
import { env } from "@core/config";
import { prisma } from "@core/database/prisma/prisma-client";
import { appendAccountEvents } from "@core/database/append-account-event";
import { PgBossJobQueue } from "@core/provider/queue";
import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { startAccountEventJobs } from "@modules/webhooks/infrastructure/job/account-events.job";
import { accountWebhookSecretContext } from "@modules/webhooks/domain/entity/account-webhook.entity";
import { PrismaAccountWebhooksRepository } from "@modules/webhooks/infrastructure/repository/prisma-account-webhooks.repository";
import { PrismaWebhookDeliveriesRepository } from "@modules/webhooks/infrastructure/repository/prisma-webhook-deliveries.repository";
import type { IWebhookSender } from "@modules/webhooks/domain/provider/webhook-sender.interface";
import type { IContentCipher, ILoggerProvider } from "@shared/provider";

const summary = (values: number[]) => {
  values.sort((a, b) => a - b);
  return {
    samples: values.length,
    p95: values[Math.ceil(values.length * 0.95) - 1],
    p99: values[Math.ceil(values.length * 0.99) - 1],
    max: values.at(-1),
  };
};
const report = (result: object) =>
  process.stdout.write(JSON.stringify(result) + "\n");

async function run() {
  const url = new URL(env.DATABASE_URL);
  assert.equal(env.NODE_ENV, "local");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/pingo_load");
  assert.equal(url.search, "?schema=public");
  assert.equal(await prisma.account.count(), 0);
  const soak = process.argv.includes("--soak");
  const full = soak || process.argv.includes("--ramp");
  const compare = process.argv.includes("--http");
  assert(!(full && compare));
  const traffic = compare ? await startTraffic() : undefined;
  const phases = compare
    ? ([
        [60, 0],
        [120, 20],
      ] as const)
    : full
      ? ([
          [1800, 5],
          [900, 10],
          [60, 25],
          [60, 5],
          ...(soak ? [[86400, 5] as const] : []),
        ] as const)
      : ([
          [8, 5],
          [8, 10],
          [4, 25],
          [4, 5],
        ] as const);
  const hooks = new PrismaAccountWebhooksRepository();
  const repo = new PrismaWebhookDeliveriesRepository();
  const cipher = container.resolve<IContentCipher>(DI_TOKENS.SecretCipher);
  const accounts: string[] = [];
  const seq = new Map<string, number>();
  const effects = new Set<string>();
  const anomalies: string[] = [];
  let posts = 0,
    faults = 0;
  const receiver = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += String(chunk);
    const { eventId, seq: n } = JSON.parse(body) as {
      eventId: string;
      seq: number;
    };
    const hook = req.url!.slice(1);
    const key = hook + "/" + eventId;
    posts++;
    if (!effects.has(key)) {
      if (n !== Number(seq.get(hook)) + 1) anomalies.push("sequence");
      seq.set(hook, n);
      effects.add(key);
      const m = full || compare ? 997 : 67;
      if (n % m === 0) {
        faults++;
        switch ((n / m) % 4) {
          case 0:
            req.socket.destroy();
            return;
          case 1:
            res.writeHead(429).end();
            return;
          case 2:
            res.writeHead(503).end();
            return;
          default:
            await sleep(1500);
            break;
        }
      }
    }
    res.writeHead(204).end();
  });
  await new Promise<void>((resolve) =>
    receiver.listen(0, "127.0.0.1", resolve),
  );
  const address = receiver.address();
  assert(address && typeof address !== "string");
  const local = "http://127.0.0.1:" + address.port;
  container.registerInstance<IWebhookSender>(DI_TOKENS.WebhookSender, {
    async send(request) {
      if (!(await request.beforePost?.()))
        return {
          ok: false,
          retryable: false,
          error: "stale",
          statusCode: null,
        };
      const path = new URL(request.url).pathname;
      assert(seq.has(path.slice(1)));
      const signal = AbortSignal.timeout(1000);
      try {
        const result = await fetch(local + path, {
          method: "POST",
          redirect: "error",
          body: JSON.stringify(request.event),
          signal,
        });
        return result.ok
          ? { ok: true, statusCode: result.status }
          : {
              ok: false,
              statusCode: result.status,
              retryable: true,
              error: "http_error",
            };
      } catch {
        return {
          ok: false,
          statusCode: null,
          retryable: true,
          error: signal.aborted ? "timeout" : "network_error",
        };
      }
    },
  });
  const queue = container.resolve(PgBossJobQueue);
  const stop = await startAccountEventJobs(
    queue,
    container.resolve<ILoggerProvider>(DI_TOKENS.LoggerProvider),
  );
  try {
    for (let i = 0; i < 3; i++) {
      const accountId =
        i === 0 && traffic
          ? traffic.accountId
          : (
              await prisma.account.create({
                data: { name: "Load " + i },
              })
            ).id;
      accounts.push(accountId);
      const id = randomUUID();
      seq.set(id, 0);
      const sealedSecret = cipher.seal(
        accountWebhookSecretContext(id),
        "whsec_c2VjcmV0",
      );
      await hooks.create(
        {
          id,
          accountId,
          url: "https://receiver.invalid/" + id,
          eventTypes: ["deal.won"],
          pipelineIds: [],
          sealedSecret,
        },
        5,
      );
    }
    await sleep(1000);
    let produced = 0;
    for (const [duration, rate] of phases) {
      const start = Date.now(),
        writes: number[] = [],
        reads: number[] = [];
      let maxBacklog = 0;
      const httpReads: number[] = [],
        httpWrites: number[] = [];
      for (let i = 0; i < duration; i++) {
        const now = Date.now();
        const events = Array.from({ length: rate }, () => {
          const k = produced++ % 10;
          return {
            accountId: accounts[k < 8 ? 0 : k - 7]!,
            type: "deal.won" as const,
            dealId: randomUUID(),
            pipelineId: "p1",
            payload: {},
            origin: SYSTEM_ORIGIN,
          };
        });
        if (events.length) {
          await prisma.$transaction((tx) => appendAccountEvents(tx, events));
          writes.push(Date.now() - now);
        }
        if (traffic) {
          const sample = await traffic.sample();
          httpReads.push(sample.read);
          httpWrites.push(sample.write);
        }
        if (i % 5 === 0) {
          const t = Date.now();
          const view = await repo.operations(accounts[0]!, { view: "queue" });
          reads.push(Date.now() - t);
          maxBacklog = Math.max(maxBacklog, view.counts.pending);
        }
        if ((i + 1) % 60 === 0)
          report({
            rate,
            seconds: i + 1,
            produced,
            posts,
            faults,
            effects: effects.size,
          });
        await sleep(Math.max(0, start + (i + 1) * 1000 - Date.now()));
      }
      report({
        rate,
        duration,
        actualMs: Date.now() - start,
        produced,
        posts,
        faults,
        effects: effects.size,
        maxBacklog,
        writes: summary(writes),
        reads: summary(reads),
        ...(traffic && {
          httpReads: summary(httpReads),
          httpWrites: summary(httpWrites),
        }),
      });
    }
    const end = Date.now();
    while (
      Date.now() - end < 120000 &&
      (await prisma.webhook_delivery.count({
        where: { status: "DELIVERED" },
      })) < produced
    )
      await sleep(500);
    const accepted = await prisma.delivery_attempt.count({
      where: { outcome: "accepted" },
    });
    const retries = await prisma.delivery_attempt.count({
      where: { outcome: "retry" },
    });
    const pending = await prisma.webhook_delivery.count({
      where: { status: "PENDING" },
    });
    const over = await prisma.webhook_delivery.count({
      where: { attempts: { gt: 3 } },
    });
    const timings =
      await prisma.$queryRaw`SELECT percentile_disc(ARRAY[0.95,0.99]) WITHIN GROUP (ORDER BY extract(epoch from (published_at-created_at))*1000)::float8[] AS publish_ms FROM account_event`;
    const waits = await prisma.$queryRaw`
      WITH lines AS (
        SELECT id,created_at,lag(updated_at) OVER (PARTITION BY account_webhook_id ORDER BY event_seq,id) AS previous
        FROM webhook_delivery
      )
      SELECT percentile_disc(ARRAY[0.95,0.99]) WITHIN GROUP
        (ORDER BY extract(epoch from (a.started_at - greatest(l.created_at,l.previous)))*1000)::float8[] AS first_ready_ms
      FROM lines l JOIN delivery_attempt a ON l.id=a.delivery_id WHERE a.reserved AND a.attempt=1`;
    const mismatches = await prisma.$queryRaw`
      SELECT count(*)::int AS invalid FROM webhook_delivery d
      JOIN account_webhook h ON h.id=d.account_webhook_id
      LEFT JOIN account_event e ON e.id=d.event_id AND e.account_id=h.account_id AND d.event_seq=e.seq
      WHERE e.id IS NULL`;
    const outcomes = await prisma.delivery_attempt.groupBy({
      by: ["outcome", "http_code", "error"],
      _count: true,
    });
    const failures =
      await prisma.$queryRaw`SELECT count(*)::int AS failed FROM pgboss.job WHERE state='failed'`;
    report({
      drainMs: Date.now() - end,
      produced,
      posts,
      faults,
      effects: effects.size,
      lines: [...seq.values()],
      accepted,
      retries,
      pending,
      over,
      anomalies: anomalies.length,
      timings,
      waits,
      mismatches,
      outcomes,
      failures,
    });
    assert.deepEqual(mismatches, [{ invalid: 0 }]);
    assert.equal(accepted, produced);
    assert.equal(posts, produced + faults);
    assert.equal(retries, faults);
    assert.equal(effects.size, produced);
    assert.deepEqual(
      [...seq.values()],
      [0.8 * produced, 0.1 * produced, 0.1 * produced],
    );
    assert.equal(pending + over + anomalies.length, 0);
    assert.deepEqual(failures, [{ failed: 0 }]);
  } finally {
    traffic?.close();
    stop();
    await queue.stop();
    receiver.close();
    receiver.closeAllConnections();
    for (const id of accounts) await prisma.account.delete({ where: { id } });
    await prisma.$disconnect();
  }
}
run()
  .then(() => process.exit(0))
  .catch((error) => {
    process.stderr.write(String(error) + "\n");
    process.exit(1);
  });
