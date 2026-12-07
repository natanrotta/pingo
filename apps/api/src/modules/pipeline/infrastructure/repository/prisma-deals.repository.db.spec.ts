import { prisma } from "@core/database/prisma/prisma-client";
import { sqlStateOf } from "@core/database/prisma/prisma-error-mapper";
import { inTransaction } from "@core/database/transaction";
import { ErrorCodes } from "@shared/error/error-codes";
import { noTestDatabase } from "@test/database";
import type { DealStatus } from "@pingo/shared-types";
import type { PipelineStage } from "@modules/pipeline/domain/entity/pipeline-stage.entity";
import type { DealColumnQuery } from "@modules/pipeline/domain/repository/deals-repository.interface";
import { PrismaDealsRepository } from "./prisma-deals.repository";
import { PrismaPipelineGroupsRepository } from "./prisma-pipeline-groups.repository";
import { PrismaPipelinesRepository } from "./prisma-pipelines.repository";
import { PrismaPipelineStagesRepository } from "./prisma-pipeline-stages.repository";

const sqlState = async (work: Promise<unknown>): Promise<string | null> => {
  try {
    await work;
    return null;
  } catch (error) {
    return sqlStateOf(error);
  }
};

describe.skipIf(noTestDatabase)("pipeline repositories (Postgres)", () => {
  const groups = new PrismaPipelineGroupsRepository();
  const pipelines = new PrismaPipelinesRepository();
  const stages = new PrismaPipelineStagesRepository();
  const deals = new PrismaDealsRepository();

  let accountId: string;
  let otherAccountId: string;
  let pipelineId: string;
  let base: PipelineStage;
  let done: PipelineStage;
  let contactId: string;

  const newContact = async (
    account = accountId,
    data: { name?: string; email?: string } = {},
  ) =>
    (
      await prisma.contact.create({
        data: { account_id: account, name: "Ana", source: "MANUAL", ...data },
      })
    ).id;

  const newStage = (
    position: number,
    kind: "CUSTOM" | "ENTRY" | "EXIT" = "CUSTOM",
  ) =>
    prisma.pipeline_stage.create({
      data: {
        account_id: accountId,
        pipeline_id: pipelineId,
        name: `Etapa ${position}`,
        color: "blue",
        kind,
        position,
      },
    });

  /** At the top of `stage`. */
  const newDeal = async (
    stage: PipelineStage,
    contact = contactId,
    tagIds: string[] = [],
  ) =>
    (await deals.create(accountId, {
      pipelineId,
      stageId: stage.id,
      contactId: contact,
      tagIds,
    }))!;

  const setStatus = (
    id: string,
    status: DealStatus,
    lostReason = null as string | null,
  ) => deals.changeStatus(accountId, id, { status, lostReason }, new Date());

  const column = (stage: PipelineStage, rest: Partial<DealColumnQuery> = {}) =>
    deals.listColumn(accountId, {
      pipelineId,
      stageId: stage.id,
      filter: {},
      sort: "manual",
      limit: 30,
      ...rest,
    });

  beforeEach(async () => {
    accountId = (await prisma.account.create({ data: { name: "db spec" } })).id;
    otherAccountId = (await prisma.account.create({ data: { name: "other" } }))
      .id;
    const group = await groups.create(accountId, {
      name: "Geral",
      color: "gray",
      emoji: "🚀",
    });
    const created = await pipelines.create(accountId, {
      groupId: group.id,
      name: "Inbound",
    });
    pipelineId = created.pipeline.id;
    [base, done] = created.stages as [PipelineStage, PipelineStage];
    contactId = await newContact();
  });

  afterEach(async () => {
    // The account takes everything with it, NO ACTION foreign keys included.
    await prisma.account.deleteMany({
      where: { id: { in: [accountId, otherAccountId] } },
    });
  });

  it("creates a pipeline with Base and Concluído, after the group's last", async () => {
    expect(base.toJSON()).toMatchObject({
      name: "Base",
      kind: "ENTRY",
      position: 0,
    });
    expect(done.toJSON()).toMatchObject({
      name: "Concluído",
      kind: "EXIT",
      position: 1,
    });
    const [group] = await groups.list(accountId);
    const second = await pipelines.create(accountId, {
      groupId: group!.id,
      name: "Indicações",
    });
    expect(second.pipeline.toJSON().position).toBe(1);
    expect(await stages.listByPipeline(otherAccountId, pipelineId)).toEqual([]);
  });

  it("keeps group and pipeline names unique per account, whatever the case", async () => {
    await expect(
      groups.create(accountId, { name: "GERAL", color: "red", emoji: "🔥" }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_GROUP_NAME_TAKEN });
    const [group] = await groups.list(accountId);
    await expect(
      pipelines.create(accountId, { groupId: group!.id, name: "inbound" }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_NAME_TAKEN });
    const other = await groups.create(otherAccountId, {
      name: "Geral",
      color: "gray",
      emoji: "🚀",
    });
    expect(other.position).toBe(0);
  });

  it("keeps one default group per account", async () => {
    await prisma.pipeline_group.updateMany({
      where: { account_id: accountId },
      data: { is_default: true },
    });
    const second = prisma.pipeline_group.create({
      data: {
        account_id: accountId,
        name: "Outro",
        color: "red",
        emoji: "🔥",
        position: 1,
        is_default: true,
      },
    });
    expect(await sqlState(second)).toBe("23505");
  });

  it("keeps one Base, first, and one Concluído per pipeline", async () => {
    expect(await sqlState(newStage(0, "ENTRY"))).toBe("23505");
    expect(await sqlState(newStage(6, "EXIT"))).toBe("23505");
    await prisma.pipeline_stage.delete({ where: { id: base.id } });
    expect(await sqlState(newStage(3, "ENTRY"))).toBe("23514");
  });

  it("swaps two stage positions inside one transaction", async () => {
    const two = await newStage(2);
    const three = await newStage(3);
    await inTransaction(async (tx) => {
      await tx.pipeline_stage.update({
        where: { id: two.id },
        data: { position: 3 },
      });
      await tx.pipeline_stage.update({
        where: { id: three.id },
        data: { position: 2 },
      });
    });
    expect(await sqlState(newStage(3))).toBe("23505");
  });

  it("orders a stage byte by byte, like deal-position, and never repeats a key", async () => {
    for (const position of ["a1", "a0V", "Zz", "a0"]) {
      await prisma.deal.create({
        data: {
          account_id: accountId,
          pipeline_id: pipelineId,
          stage_id: base.id,
          contact_id: contactId,
          position,
        },
      });
    }
    const listed = await deals.listByStage(accountId, base.id);
    expect(listed.map((deal) => deal.position)).toEqual([
      "Zz",
      "a0",
      "a0V",
      "a1",
    ]);
    const duplicate = prisma.deal.create({
      data: {
        account_id: accountId,
        pipeline_id: pipelineId,
        stage_id: base.id,
        contact_id: contactId,
        position: "a0",
      },
    });
    expect(await sqlState(duplicate)).toBe("23505");
    expect(await deals.listByStage(otherAccountId, base.id)).toEqual([]);
  });

  it("puts a new deal at the top, with its own tags, and two at once never collide", async () => {
    const tag = await prisma.tag.create({
      data: { account_id: accountId, label: "VIP", color: "pink" },
    });
    const first = await newDeal(base, contactId, [tag.id]);
    const created = await Promise.all(
      Array.from({ length: 5 }, () => newDeal(base)),
    );
    const listed = await deals.listByStage(accountId, base.id);
    expect(listed).toHaveLength(6);
    expect(listed.at(-1)?.id).toBe(first.id);
    expect(new Set(listed.map((deal) => deal.position)).size).toBe(6);
    expect(created.every((deal) => deal.position < first.position)).toBe(true);
    expect(
      (await deals.findById(accountId, first.id))?.toJSON().tagIds,
    ).toEqual([tag.id]);
    expect(await deals.findById(otherAccountId, first.id)).toBeNull();
  });

  it("creates a deal won or lost in Concluído, reopening in the stage picked", async () => {
    const custom = await newStage(2);
    const created = (await deals.create(accountId, {
      pipelineId,
      stageId: custom.id,
      contactId,
      tagIds: [],
      close: { status: "LOST", lostReason: "  Preço  " },
    }))!;
    expect(created.toJSON()).toMatchObject({
      stageId: done.id,
      status: "LOST",
      lostReason: "Preço",
    });
    expect(created.reopenStageId).toBe(custom.id);
    const reopened = await setStatus(created.id, "OPEN");
    expect(reopened?.toJSON()).toMatchObject({
      stageId: custom.id,
      status: "OPEN",
      lostReason: null,
      closedAt: null,
    });
  });

  it("never starts a deal in Concluído, in another pipeline's stage, or for a contact that is gone", async () => {
    await expect(newDeal(done)).rejects.toMatchObject({
      code: ErrorCodes.DEAL_STATUS_STAGE_MISMATCH,
    });
    const [group] = await groups.list(accountId);
    const other = await pipelines.create(accountId, {
      groupId: group!.id,
      name: "Eventos",
    });
    await expect(newDeal(other.stages[0]!)).rejects.toMatchObject({
      code: ErrorCodes.PIPELINE_STAGE_NOT_FOUND,
    });
    const gone = await newContact();
    await prisma.contact.update({
      where: { id: gone },
      data: { deleted_at: new Date() },
    });
    for (const contact of [gone, await newContact(otherAccountId)]) {
      await expect(newDeal(base, contact)).rejects.toMatchObject({
        code: ErrorCodes.CONTACT_NOT_FOUND,
      });
    }
    expect(
      await deals.create(otherAccountId, {
        pipelineId,
        stageId: base.id,
        contactId,
        tagIds: [],
      }),
    ).toBeNull();
  });

  it("never links a deal to another account's data or another pipeline's stage", async () => {
    const foreignContact = await newContact(otherAccountId);
    const foreign = prisma.deal.create({
      data: {
        account_id: accountId,
        pipeline_id: pipelineId,
        stage_id: base.id,
        contact_id: foreignContact,
        position: "a0",
      },
    });
    expect(await sqlState(foreign)).toBe("23503");

    const [group] = await groups.list(accountId);
    const other = await pipelines.create(accountId, {
      groupId: group!.id,
      name: "Eventos",
    });
    const crossed = prisma.deal.create({
      data: {
        account_id: accountId,
        pipeline_id: pipelineId,
        stage_id: other.stages[0]!.id,
        contact_id: contactId,
        position: "a0",
      },
    });
    expect(await sqlState(crossed)).toBe("23503");
  });

  it("closes to the top of Concluído, swaps won and lost in place, and reopens at the top of its stage", async () => {
    const older = await newDeal(base);
    const deal = await newDeal(base);
    await setStatus(older.id, "WON");
    const lost = await setStatus(deal.id, "LOST", "Preço");
    expect(lost?.toJSON()).toMatchObject({
      status: "LOST",
      stageId: done.id,
      lostReason: "Preço",
    });
    expect(
      lost!.position < (await deals.findById(accountId, older.id))!.position,
    ).toBe(true);
    const won = await setStatus(deal.id, "WON", "ignored");
    expect(won?.toJSON()).toMatchObject({ status: "WON", lostReason: null });
    expect(won?.position).toBe(lost?.position);
    expect(
      await deals.changeStatus(
        otherAccountId,
        deal.id,
        { status: "OPEN", lostReason: null },
        new Date(),
      ),
    ).toBeNull();

    const reopened = await setStatus(deal.id, "OPEN");
    expect(reopened?.toJSON()).toMatchObject({
      status: "OPEN",
      stageId: base.id,
    });

    const openWithDate = prisma.deal.update({
      where: { id: deal.id },
      data: { closed_at: new Date() },
    });
    expect(await sqlState(openWithDate)).toBe("23514");
    const wonWithReason = prisma.deal.update({
      where: { id: older.id },
      data: { lost_reason: "x" },
    });
    expect(await sqlState(wonWithReason)).toBe("23514");
  });

  it("keeps a stage with deals, and reopens in Base once the closed deal's stage is gone", async () => {
    const row = await newStage(2);
    const custom = (await stages.listByPipeline(accountId, pipelineId)).find(
      (stage) => stage.id === row.id,
    )!;
    const open = await newDeal(custom);
    expect(
      await sqlState(
        prisma.pipeline_stage.delete({ where: { id: custom.id } }),
      ),
    ).toBe("23503");

    await setStatus(open.id, "WON");
    await prisma.pipeline_stage.delete({ where: { id: custom.id } });
    expect(
      (await deals.findById(accountId, open.id))?.reopenStageId,
    ).toBeNull();
    expect((await setStatus(open.id, "OPEN"))?.stageId).toBe(base.id);
  });

  it("pages a column in manual order and by the time in the stage", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.unshift((await newDeal(base)).id);
    await prisma.$executeRaw`
      UPDATE deal SET stage_entered_at = now() - (position_rank * interval '1 hour')
      FROM (SELECT id AS rid, row_number() OVER (ORDER BY random()) AS position_rank
            FROM deal WHERE account_id = ${accountId}) ranked
      WHERE deal.id = ranked.rid`;
    const byTime = await prisma.deal.findMany({
      where: { account_id: accountId },
      orderBy: [{ stage_entered_at: "asc" }, { id: "asc" }],
      select: { id: true },
    });

    const walk = async (sort: DealColumnQuery["sort"]) => {
      const seen: string[] = [];
      let after: DealColumnQuery["after"];
      do {
        const page = await column(base, { sort, after, limit: 2 });
        seen.push(...page.cards.map((card) => card.id));
        after = page.next ?? undefined;
      } while (after);
      return seen;
    };
    expect(await walk("manual")).toEqual(ids);
    expect(await walk("longestInStage")).toEqual(byTime.map(({ id }) => id));
    expect(await walk("shortestInStage")).toEqual(
      byTime.map(({ id }) => id).reverse(),
    );
  });

  it("filters the columns and the counts the same way: search, tags of the contact or the deal, status", async () => {
    const custom = await newStage(2);
    const stage = (await stages.listByPipeline(accountId, pipelineId)).find(
      (s) => s.id === custom.id,
    )!;
    const vip = await prisma.tag.create({
      data: { account_id: accountId, label: "VIP", color: "pink" },
    });
    const hot = await prisma.tag.create({
      data: { account_id: accountId, label: "Quente", color: "red" },
    });
    const joao = await newContact(accountId, {
      name: "João Silva",
      email: "joao@exemplo.com",
    });
    await prisma.contact_tag.create({
      data: { account_id: accountId, contact_id: joao, tag_id: vip.id },
    });
    const phone = await prisma.phone.create({
      data: {
        account_id: accountId,
        owner_type: "CONTACT",
        e164: "+5548991023381",
        country_code: "55",
        national_number: "48991023381",
      },
    });
    const maria = await newContact(accountId, { name: "Maria" });
    await prisma.contact.update({
      where: { id: maria },
      data: { phone_id: phone.id },
    });

    const joaoDeal = await newDeal(base, joao);
    const mariaDeal = await newDeal(stage, maria, [hot.id]);
    const anaDeal = await newDeal(stage);
    await setStatus(anaDeal.id, "LOST", "Preço");

    const ids = async (filter: Parameters<typeof deals.board>[2], at = base) =>
      (await column(at, { filter })).cards.map((card) => card.id);

    expect(await ids({ search: "joao" })).toEqual([joaoDeal.id]);
    expect(await ids({ search: "9910 23" }, stage)).toEqual([mariaDeal.id]);
    expect(await ids({ tagIds: [vip.id] })).toEqual([joaoDeal.id]);
    expect(await ids({ tagIds: [hot.id, vip.id] }, stage)).toEqual([
      mariaDeal.id,
    ]);
    expect(await ids({ statuses: ["LOST"] }, done)).toEqual([anaDeal.id]);
    expect(await ids({ statuses: ["OPEN"] }, done)).toEqual([]);

    const all = await deals.board(accountId, pipelineId, {});
    expect(all).toMatchObject({ open: 2, won: 0, lost: 1 });
    expect(all.byStage.get(base.id)).toBe(1);
    expect(all.byStage.get(stage.id)).toBe(1);
    expect(all.byStage.get(done.id)).toBe(1);
    const tagged = await deals.board(accountId, pipelineId, {
      tagIds: [vip.id, hot.id],
      statuses: ["OPEN"],
    });
    expect(tagged).toMatchObject({ open: 2, won: 0, lost: 0 });
    expect(await deals.board(otherAccountId, pipelineId, {})).toMatchObject({
      open: 0,
      lost: 0,
    });

    const card = await deals.findCard(accountId, joaoDeal.id);
    expect(card).toMatchObject({
      contact: { name: "João Silva", email: "joao@exemplo.com", phone: null },
      contactTags: [{ id: vip.id, label: "VIP", color: "pink" }],
      dealTags: [],
    });
    // Drawn by the database when the contact was created.
    expect(card?.contact.avatarRef).toMatch(/^avatar-(0[1-9]|[12]\d|3[0-2])$/);
    expect((await deals.findCard(accountId, mariaDeal.id))?.contact.phone).toBe(
      "+5548991023381",
    );
    expect(await deals.findCard(otherAccountId, joaoDeal.id)).toBeNull();
  });

  it("sets the deal's own tags", async () => {
    const [a, b] = await Promise.all(
      ["A", "B"].map((label) =>
        prisma.tag.create({
          data: { account_id: accountId, label, color: "blue" },
        }),
      ),
    );
    const deal = await newDeal(base, contactId, [a!.id]);
    expect(await deals.setTags(accountId, deal.id, [b!.id])).toBe(true);
    expect((await deals.findById(accountId, deal.id))?.toJSON().tagIds).toEqual(
      [b!.id],
    );
    expect(await deals.setTags(otherAccountId, deal.id, [])).toBe(false);
  });

  it("keeps a deal's value and description, changes and clears them, and the CHECKs hold", async () => {
    const deal = (await deals.create(accountId, {
      pipelineId,
      stageId: base.id,
      contactId,
      tagIds: [],
      valueCents: 9_999_999_999_999,
      description: "<p><strong>Plano</strong></p>",
    }))!;
    expect(deal.valueCents).toBe(9_999_999_999_999);
    expect(await deals.findCard(accountId, deal.id)).toMatchObject({
      valueCents: 9_999_999_999_999,
      description: "<p><strong>Plano</strong></p>",
    });
    // Many deals of one contact in one origin.
    const again = await newDeal(base);
    expect(again.contactId).toBe(contactId);
    expect(again.valueCents).toBeNull();
    expect(again.description).toBeNull();

    expect(await deals.update(accountId, deal.id, { valueCents: 0 })).toBe(
      true,
    );
    expect(await deals.findCard(accountId, deal.id)).toMatchObject({
      valueCents: 0,
      description: "<p><strong>Plano</strong></p>",
    });
    expect(
      await deals.update(accountId, deal.id, {
        valueCents: null,
        description: null,
      }),
    ).toBe(true);
    expect(await deals.findCard(accountId, deal.id)).toMatchObject({
      valueCents: null,
      description: null,
    });
    expect(await deals.update(otherAccountId, deal.id, { valueCents: 1 })).toBe(
      false,
    );

    expect(
      await sqlState(
        prisma.deal.update({
          where: { id: deal.id },
          data: { value_cents: -1n },
        }),
      ),
    ).toBe("23514");
    expect(
      await sqlState(
        prisma.deal.update({
          where: { id: deal.id },
          data: { value_cents: 10_000_000_000_000n },
        }),
      ),
    ).toBe("23514");
    expect(
      await sqlState(
        prisma.deal.update({
          where: { id: deal.id },
          data: { description: "a".repeat(20_001) },
        }),
      ),
    ).toBe("23514");
  });

  const order = async (stage: PipelineStage) =>
    (await deals.listByStage(accountId, stage.id)).map((deal) => deal.id);
  const move = (
    id: string,
    stage: PipelineStage,
    beforeId?: string,
    afterId?: string,
  ) =>
    deals.move(
      accountId,
      id,
      { stageId: stage.id, beforeId, afterId },
      new Date(),
    );

  it("moves between the neighbours as they are now, and an anchor gone is the top", async () => {
    const [, target] = (await stages.save(accountId, pipelineId, [
      { name: "Proposta", color: "blue" },
    ]))! as [PipelineStage, PipelineStage];
    const a = await newDeal(base);
    const b = await newDeal(base);
    const c = await newDeal(base);
    expect(await order(base)).toEqual([c.id, b.id, a.id]);

    await move(c.id, base, a.id);
    expect(await order(base)).toEqual([b.id, a.id, c.id]);
    await move(c.id, base, undefined, a.id);
    expect(await order(base)).toEqual([b.id, c.id, a.id]);

    const moved = (await move(a.id, target))!;
    expect(moved.stageId).toBe(target.id);
    expect(moved.stageEnteredAt.getTime()).toBeGreaterThan(
      a.stageEnteredAt.getTime() - 1,
    );
    // `a` left Base: dropped after it, `b` goes to the top.
    await move(b.id, base, a.id);
    expect(await order(base)).toEqual([b.id, c.id]);
    await expect(move(b.id, done)).rejects.toMatchObject({
      code: ErrorCodes.DEAL_STATUS_STAGE_MISMATCH,
    });
  });

  it("queues two moves to one point: both land, in order, with different keys", async () => {
    const a = await newDeal(base);
    const b = await newDeal(base);
    const c = await newDeal(base);
    const d = await newDeal(base);
    // d, c, b, a: both b and a go right after d at once.
    await Promise.all([move(b.id, base, d.id), move(a.id, base, d.id)]);
    const ids = await order(base);
    expect(ids[0]).toBe(d.id);
    expect(new Set(ids.slice(1, 3))).toEqual(new Set([a.id, b.id]));
    expect(ids[3]).toBe(c.id);
    const keys = (await deals.listByStage(accountId, base.id)).map(
      (deal) => deal.position,
    );
    expect(new Set(keys).size).toBe(4);
  });

  it("renumbers a stage whose keys grew too long, in the same order", async () => {
    const a = await newDeal(base);
    const b = await newDeal(base);
    const c = await newDeal(base);
    let longest = 0;
    for (let i = 0; i < 400; i++) {
      const [first, , third] = await order(base);
      await move(third!, base, first!);
      const keys = (await deals.listByStage(accountId, base.id)).map(
        (deal) => deal.position,
      );
      longest = Math.max(longest, ...keys.map((key) => key.length));
    }
    expect(longest).toBeGreaterThan(30);
    expect(longest).toBeLessThanOrEqual(64);
    expect(new Set(await order(base))).toEqual(new Set([a.id, b.id, c.id]));
  }, 60_000);

  it("takes a closed deal out of Concluído open, and reorders one inside it closed", async () => {
    const a = await newDeal(base);
    const b = await newDeal(base);
    await setStatus(a.id, "WON");
    await setStatus(b.id, "LOST", "Preço");
    expect(await order(done)).toEqual([b.id, a.id]);
    const reordered = (await move(b.id, done, a.id))!;
    expect(reordered).toMatchObject({ status: "LOST", lostReason: "Preço" });
    expect(await order(done)).toEqual([a.id, b.id]);
    const opened = (await move(a.id, base))!;
    expect(opened).toMatchObject({
      status: "OPEN",
      closedAt: null,
      reopenStageId: null,
    });
  });

  it("imports 500 contacts at the top of a stage in one call, skipping the deleted and strangers", async () => {
    const old = await newDeal(base);
    const many = await prisma.contact.createManyAndReturn({
      data: Array.from({ length: 500 }, (_, i) => ({
        account_id: accountId,
        name: `Contato ${i}`,
        source: "MANUAL" as const,
      })),
      select: { id: true },
    });
    const ids = many.map(({ id }) => id);
    const gone = await newContact();
    await prisma.contact.update({
      where: { id: gone },
      data: { deleted_at: new Date() },
    });
    const stranger = await newContact(otherAccountId);

    const created = await deals.importMany(accountId, pipelineId, base.id, [
      ...ids,
      gone,
      stranger,
    ]);

    expect(created).toBe(500);
    const all = await order(base);
    expect(all).toHaveLength(501);
    expect(all[500]).toBe(old.id);
    const first = await deals.findById(accountId, all[0]!);
    expect(first?.contactId).toBe(ids[0]);
    // A contact with deals in the origin already gets one more.
    expect(
      await deals.importMany(accountId, pipelineId, base.id, [contactId]),
    ).toBe(1);
    expect(
      await prisma.deal.count({
        where: { pipeline_id: pipelineId, contact_id: contactId },
      }),
    ).toBe(2);
    await expect(
      deals.importMany(accountId, pipelineId, done.id, ids.slice(0, 1)),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_STATUS_STAGE_MISMATCH });
    expect(
      await deals.importMany(otherAccountId, pipelineId, base.id, ids),
    ).toBeNull();
  }, 30_000);

  it("deletes a pipeline with its stages and deals", async () => {
    const deal = await newDeal(base);
    await prisma.pipeline.delete({ where: { id: pipelineId } });
    expect(await deals.findById(accountId, deal.id)).toBeNull();
    expect(await deals.delete(accountId, deal.id)).toBe(false);
  });

  it("waits for a delete of the contact running now, and then makes no deal", async () => {
    let locked!: () => void;
    let release!: () => void;
    const holding = new Promise<void>((resolve) => (locked = resolve));
    const released = new Promise<void>((resolve) => (release = resolve));
    // What a delete holds: the contact's row lock, its trigger already run.
    const deletion = inTransaction(async (tx) => {
      await tx.contact.update({
        where: { id: contactId },
        data: { deleted_at: new Date() },
      });
      locked();
      await released;
    });
    await holding;
    const creating = newDeal(base);
    await new Promise((resolve) => setTimeout(resolve, 200));
    release();
    await deletion;

    await expect(creating).rejects.toMatchObject({
      code: ErrorCodes.CONTACT_NOT_FOUND,
    });
    expect(await prisma.deal.count({ where: { contact_id: contactId } })).toBe(
      0,
    );
  });

  it("makes a stage save wait for a deal being placed, and the other way round", async () => {
    const custom = (await stages.save(accountId, pipelineId, [
      { name: "Contato", color: "blue" },
    ]))![1]!;
    const deal = await newDeal(custom);
    const results = await Promise.allSettled([
      stages.save(accountId, pipelineId, []),
      setStatus(deal.id, "WON"),
      newDeal(base),
    ]);
    expect(results.map((result) => result.status)).toEqual([
      "fulfilled",
      "fulfilled",
      "fulfilled",
    ]);
    const counts = await stages.countDeals(accountId, pipelineId);
    expect([...counts.values()].reduce((a, b) => a + b, 0)).toBe(2);
  });
});
