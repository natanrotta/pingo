import { randomUUID } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import { agentOrigin } from "@modules/activity/domain/value-object/actor";
import { AddDealNoteUseCase } from "@modules/pipeline/application/use-case/deals";
import { noTestDatabase } from "@test/database";
import { PrismaDealHistory } from "./deal-transaction";
import { PrismaDealNotesRepository } from "./prisma-deal-notes.repository";
import { PrismaDealsRepository } from "./prisma-deals.repository";
import { PrismaPipelineGroupsRepository } from "./prisma-pipeline-groups.repository";
import { PrismaPipelinesRepository } from "./prisma-pipelines.repository";

describe.skipIf(noTestDatabase)("deal notes (Postgres)", () => {
  const notes = new PrismaDealNotesRepository();
  const deals = new PrismaDealsRepository();
  let accountId: string;
  let otherAccountId: string;
  let dealId: string;
  let agentId: string;
  let userId: string;

  beforeEach(async () => {
    accountId = (await prisma.account.create({ data: { name: "db spec" } })).id;
    otherAccountId = (
      await prisma.account.create({ data: { name: "db spec other" } })
    ).id;
    const group = await new PrismaPipelineGroupsRepository().ensureDefault(
      accountId,
    );
    const { pipeline, stages } = await new PrismaPipelinesRepository().create(
      accountId,
      { groupId: group.id, name: "Inbound" },
    );
    const contact = await prisma.contact.create({
      data: { account_id: accountId, name: "Ana", source: "MANUAL" },
    });
    dealId = (await deals.create(accountId, {
      pipelineId: pipeline.id,
      stageId: stages[0]!.id,
      contactId: contact.id,
      tagIds: [],
    }))!.id;
    agentId = (
      await prisma.agent.create({
        data: {
          account_id: accountId,
          key: "sdr",
          name: "SDR",
          color: 2,
          source: "DASHBOARD",
        },
      })
    ).id;
    userId = (
      await prisma.user.create({
        data: {
          account_id: accountId,
          name: "Bia",
          email: `${randomUUID()}@example.com`,
          memberships: { create: { account_id: accountId, role: "USER" } },
        },
      })
    ).id;
  });

  afterEach(async () => {
    await prisma.account.deleteMany({
      where: { id: { in: [accountId, otherAccountId] } },
    });
    await prisma.user.deleteMany({ where: { id: userId } });
  });

  const write = (author: Parameters<typeof notes.create>[1]["author"]) =>
    notes.create(accountId, { dealId, author, text: `de ${author?.type}` });

  it("reads each with its author, the newest first, of the account only", async () => {
    const byAgent = await write({ type: "agent", agentId });
    const byUser = await write({ type: "user", userId });
    const read = await notes.listByDeals(accountId, [dealId], 10);
    expect(read.map((note) => note.toJSON().author)).toEqual([
      expect.objectContaining({ type: "user", id: userId, name: "Bia" }),
      { type: "agent", id: agentId, name: "SDR", color: 2 },
    ]);
    expect(await notes.listByDeals(accountId, [dealId], 1)).toHaveLength(1);
    expect(await notes.listByDeals(otherAccountId, [dealId], 10)).toEqual([]);
    expect(
      (
        await notes.findByIds(accountId, dealId, [byAgent.id, randomUUID()])
      ).map(({ id }) => id),
    ).toEqual([byAgent.id]);
    expect(await notes.findByIds(otherAccountId, dealId, [byUser.id])).toEqual(
      [],
    );
  });

  it("keeps the note of a member who is gone, and goes with its deal", async () => {
    await write({ type: "user", userId });
    await prisma.user.delete({ where: { id: userId } });
    const [note] = await notes.listByDeals(accountId, [dealId], 10);
    expect(note?.toJSON()).toMatchObject({ text: "de user", author: null });
    await prisma.deal.delete({ where: { id: dealId } });
    expect(await prisma.deal_note.count({ where: { deal_id: dealId } })).toBe(
      0,
    );
  });

  it("is written with its event, or not at all", async () => {
    const history = new PrismaDealHistory();
    const add = () =>
      new AddDealNoteUseCase(deals, notes, history).execute({
        accountId,
        dealId,
        text: "Quer proposta",
        origin: agentOrigin(agentId),
      });
    const note = await add();
    const [event] = await prisma.account_event.findMany({
      where: { account_id: accountId, type: "deal.note_added" },
    });
    expect(event).toMatchObject({
      deal_id: dealId,
      actor_agent_id: agentId,
      payload: { noteId: note.id },
    });
    vi.spyOn(history, "record").mockRejectedValueOnce(new Error("no log"));
    await expect(add()).rejects.toThrow("no log");
    expect(await notes.listByDeals(accountId, [dealId], 10)).toHaveLength(1);
  });

  it("refuses a deal of another account", async () => {
    await expect(
      notes.create(otherAccountId, { dealId, author: null, text: "x" }),
    ).rejects.toThrow();
  });
});
