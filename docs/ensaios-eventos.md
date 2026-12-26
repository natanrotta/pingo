# Reprodução dos ensaios de eventos

Complemento da [análise](analise-eventos.md) em `fa06a4ed`. Os nove casos caracterizam o comportamento desta versão, inclusive falhas deliberadamente reproduzidas. Após a correção, inverter as expectativas dos casos de falha antes de adotá-los como regressão.

Em cópia local com dependências instaladas, shared-types compilado, cliente Prisma gerado, Node 26, Bash e Docker, executar o bloco abaixo a partir da raiz. Ele reutiliza a preparação original de [account-event-delivery.db.spec.ts](../apps/api/src/modules/webhooks/infrastructure/repository/account-event-delivery.db.spec.ts#L128). Cria um container descartável restrito a localhost e um arquivo temporário de testes. **Nunca direcionar para uma base compartilhada**. Há um ensaio de limpeza global. Os envios HTTP e o enfileiramento são simulados. O banco, as transações, as restrições e os triggers são reais.

```bash
#!/usr/bin/env bash
set -euo pipefail
root=$(git rev-parse --show-toplevel)
doc="$root/docs/ensaios-eventos.md"
cd "$root/apps/api"
dir=src/modules/webhooks/infrastructure/repository
probe="$dir/auditoria-$$.db.spec.ts"
test ! -e "$probe"
password=$(openssl rand -hex 18)
cid=$(docker run --rm -d -e POSTGRES_PASSWORD="$password" -e POSTGRES_DB=audit \
  -p 127.0.0.1::5432 postgres:17-alpine)
trap 'docker stop "$cid" >/dev/null; rm -f "$probe"' EXIT
addr=$(docker port "$cid" 5432/tcp)
[[ "$addr" =~ ^127\.0\.0\.1:[0-9]+$ ]]
export DATABASE_URL="postgresql://postgres:$password@$addr/audit"
export API_TEST_DATABASE_URL="$DATABASE_URL"
for i in {1..30}; do
  if docker exec "$cid" pg_isready -h 127.0.0.1 -U postgres -d audit >/dev/null; then break; fi
  sleep 1
done
node_modules/.bin/prisma migrate deploy
sed -n '1,128p' "$dir/account-event-delivery.db.spec.ts" |
  sed 's/WEBHOOK_MAX_ATTEMPTS: 8/WEBHOOK_MAX_ATTEMPTS: 3/' > "$probe"
awk '/^```ts$/{copy=1;next} /^```$/{copy=0} copy' "$doc" >> "$probe"
node_modules/.bin/vitest run "$probe"
```

<details>
<summary>Casos executados pelo script</summary>

```ts
  it("control: 3 normal failures close the line and release the successor", async () => {
    const work = await listen();
    await append("deal.won", SYSTEM_ORIGIN, 2);
    await relay.execute(accountId);
    sender.result = {
      ok: false,
      retryable: true,
      statusCode: 503,
      error: "http_error",
    };
    for (let i = 0; i < 3; i++) {
      await deliver.execute(work);
      await makeDue();
    }
    expect((await rows()).map((r) => [r.status, r.attempts])).toEqual([
      ["DEAD", 3],
      ["PENDING", 1],
    ]);
  });
  it("crash after each simulated POST before persistence allows a fourth POST", async () => {
    const work = await listen();
    await append();
    await relay.execute(accountId);
    const save = vi
      .spyOn(deliveries, "markDelivered")
      .mockRejectedValue(new Error("crash"));
    const start = Date.now();
    try {
      for (let i = 0; i < 3; i++) {
        vi.setSystemTime(start + i * 120000);
        await expect(deliver.execute(work)).rejects.toThrow("crash");
      }
      save.mockRestore();
      vi.setSystemTime(start + 360000);
      await deliver.execute(work);
      const attempts = await prisma.delivery_attempt.findMany({
        where: { account_id: accountId },
        orderBy: { attempt: "asc" },
      });
      console.log(
        "POSTs",
        sent().length,
        "IDs",
        new Set(sent().map((x) => x.eventId)).size,
        attempts.map((a) => [a.attempt, a.outcome]),
      );
      expect(sent()).toHaveLength(4);
      expect(attempts.map((a) => a.outcome)).toEqual([
        "interrupted",
        "interrupted",
        "interrupted",
        "accepted",
      ]);
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });
  it("purge removes a pending row while it is claimed", async () => {
    const work = await listen();
    await append();
    await relay.execute(accountId);
    await prisma.webhook_delivery.updateMany({
      where: { account_webhook_id: work.webhookId },
      data: { created_at: new Date(Date.now() - 8 * 86400000) },
    });
    const claim = await deliveries.claimNext(
      work,
      new Date(Date.now() + 35000),
    );
    expect(claim).toBeTruthy();
    await deliveries.purge(new Date(Date.now() - 7 * 86400000));
    expect(await deliveries.markDelivered(claim!, 200)).toBe(false);
    expect(await rows()).toHaveLength(0);
    const attempts = await prisma.delivery_attempt.findMany({
      where: { account_id: accountId },
    });
    console.log(
      "purged",
      attempts.map((a) => [a.attempt, a.outcome]),
    );
    expect(attempts.map((a) => a.outcome).sort()).toEqual([
      "expired",
      "interrupted",
    ]);
  });
  it("a scalar JSONB blocks the next valid event", async () => {
    await listen();
    await append("deal.won", SYSTEM_ORIGIN, 2);
    const [bad] = await feed.listUnnumbered(accountId, 2);
    await prisma.account_event.update({
      where: { id: bad!.id },
      data: { payload: 42 },
    });
    for (let i = 0; i < 2; i++)
      await expect(relay.execute(accountId)).rejects.toThrow(TypeError);
    expect(await feed.lastSeq(accountId)).toBe(0);
    expect(await rows()).toHaveLength(0);
  });
  it("losing a row between selection and numbering advances the stream anyway", async () => {
    await listen();
    await append();
    const original = relays.fanOut.bind(relays);
    vi.spyOn(relays, "fanOut").mockImplementationOnce(async (batch) => {
      await prisma.account_event.delete({ where: { id: batch.eventIds[0]! } });
      return original(batch);
    });
    await relay.execute(accountId);
    expect(await feed.lastSeq(accountId)).toBe(1);
    expect(
      await prisma.account_event.count({ where: { account_id: accountId } }),
    ).toBe(0);
    expect(await rows()).toHaveLength(1);
    vi.restoreAllMocks();
  });
  it("one account, 3000 facts, five destinations", async () => {
    const targets = [];
    for (let i = 0; i < 5; i++) targets.push(await listen());
    const s = performance.now();
    for (let i = 0; i < 3; i++) await append("deal.won", SYSTEM_ORIGIN, 1000);
    const t = performance.now();
    expect(await relay.execute(accountId)).toBeInstanceOf(Date);
    const u = performance.now();
    expect(await relay.execute(accountId)).toBeNull();
    const v = performance.now();
    const all = await rows();
    expect(all).toHaveLength(15000);
    expect(
      new Set(all.map((d) => d.account_webhook_id + "/" + d.event_id)).size,
    ).toBe(15000);
    expect(await feed.lastSeq(accountId)).toBe(3000);
    const x = performance.now();
    while (await deliver.execute(targets[0]!)) {}
    const y = performance.now();
    expect(sent().map((e) => e.seq)).toEqual(
      Array.from({ length: 3000 }, (_, i) => i + 1),
    );
    expect(
      await prisma.delivery_attempt.count({
        where: { account_id: accountId, outcome: "accepted" },
      }),
    ).toBe(3000);
    console.log("ms", {
      write: t - s,
      relay1: u - t,
      relay2: v - u,
      drainOne: y - x,
    });
  }, 120000);
  it("a final 410 committed before the pause can leave the line open", async () => {
    const work = await listen();
    await append("deal.won", SYSTEM_ORIGIN, 2);
    await relay.execute(accountId);
    sender.result = {
      ok: false,
      retryable: false,
      statusCode: 410,
      error: "http_error",
    };
    vi.spyOn(webhooks, "recordDead").mockRejectedValueOnce(new Error("crash"));
    await expect(deliver.execute(work)).rejects.toThrow("crash");
    vi.restoreAllMocks();
    sender.result = { ok: true, statusCode: 204 };
    await deliver.execute(work);
    expect((await rows()).map((r) => r.status)).toEqual(["DEAD", "DELIVERED"]);
    expect(
      (await webhooks.findById(accountId, work.webhookId))?.paused,
    ).toBeNull();
  });
  it("an expired batch waits while unrelated pages are full", async () => {
    await listen();
    await append("deal.won", { ...SYSTEM_ORIGIN, batchId: randomUUID() });
    await relay.execute(accountId);
    await prisma.account_event_batch.updateMany({
      where: { account_id: accountId },
      data: { due_at: new Date(0) },
    });
    for (let i = 0; i < 2; i++) await append("deal.won", SYSTEM_ORIGIN, 1000);
    expect(await relay.execute(accountId)).toBeInstanceOf(Date);
    expect(
      (await rows()).filter((r) => r.event_type === "batch.completed"),
    ).toHaveLength(0);
    await relay.execute(accountId);
    expect(
      (await rows()).filter((r) => r.event_type === "batch.completed"),
    ).toHaveLength(1);
  }, 30000);
  it("a new event type is numbered without a matching delivery", async () => {
    await listen();
    await append();
    const [first] = await feed.listUnnumbered(accountId, 1);
    await prisma.account_event.update({
      where: { id: first!.id },
      data: { type: "deal.future" },
    });
    await relay.execute(accountId);
    expect(await feed.lastSeq(accountId)).toBe(1);
    expect(await rows()).toHaveLength(0);
  });
});
```

</details>
