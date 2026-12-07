import { prisma } from "@core/database/prisma/prisma-client";
import { noTestDatabase } from "@test/database";
import { PrismaLostReasonsRepository } from "./prisma-lost-reasons.repository";

describe.skipIf(noTestDatabase)("lost reasons (Postgres)", () => {
  const reasons = new PrismaLostReasonsRepository();
  let accountId: string;
  let otherAccountId: string;

  beforeEach(async () => {
    accountId = (await prisma.account.create({ data: { name: "db spec" } })).id;
    otherAccountId = (
      await prisma.account.create({ data: { name: "db spec other" } })
    ).id;
  });

  afterEach(async () => {
    await prisma.account.deleteMany({
      where: { id: { in: [accountId, otherAccountId] } },
    });
  });

  it("makes one live reason per label whatever its case, even at the same time", async () => {
    const made = await Promise.all(
      ["Preço", "PREÇO", "preço"].map((label) =>
        reasons.findOrCreate(accountId, label),
      ),
    );
    expect(new Set(made.map(({ reason }) => reason.id)).size).toBe(1);
    expect(made.filter(({ created }) => created)).toHaveLength(1);

    const theirs = await reasons.findOrCreate(otherAccountId, "Preço");
    expect(theirs.created).toBe(true);
    expect(await reasons.findById(accountId, theirs.reason.id)).toBeNull();

    // A deleted one frees its label and is no longer found.
    const first = made[0]!.reason;
    await prisma.deal_lost_reason.update({
      where: { id: first.id },
      data: { deleted_at: new Date() },
    });
    expect(await reasons.findById(accountId, first.id)).toBeNull();
    const again = await reasons.findOrCreate(accountId, "Preço");
    expect(again.created).toBe(true);
  });

  it("pages by label, then id, and finds a piece of it with % and _ as themselves", async () => {
    for (const label of ["Prazo", "Concorrente", "100% caro", "Sem_retorno"]) {
      await reasons.findOrCreate(accountId, label);
    }
    const first = await reasons.list(accountId, { limit: 2 });
    const second = await reasons.list(accountId, {
      limit: 2,
      after: first.next!,
    });
    expect(second.next).toBeNull();
    const all = [...first.reasons, ...second.reasons].map((r) => r.label);
    expect(all).toHaveLength(4);
    expect(new Set(all).size).toBe(4);
    expect(
      (await reasons.list(accountId, { search: "%", limit: 20 })).reasons.map(
        (r) => r.label,
      ),
    ).toEqual(["100% caro"]);
    expect(
      (await reasons.list(accountId, { search: "_", limit: 20 })).reasons.map(
        (r) => r.label,
      ),
    ).toEqual(["Sem_retorno"]);
    expect((await reasons.list(otherAccountId, { limit: 20 })).reasons).toEqual(
      [],
    );
  });
});
