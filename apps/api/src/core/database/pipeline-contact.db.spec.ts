import { prisma } from "@core/database/prisma/prisma-client";
import { inTransaction } from "@core/database/transaction";
import { noTestDatabase } from "@test/database";

/** The trigger `contact_deals`: what happens to the deals of a contact
 *  deleted for good, or merged into another one by `merge_contacts`. */
describe.skipIf(noTestDatabase)("contact_deals (Postgres)", () => {
  let accountId: string;
  let pipelineId: string;
  let stageId: string;
  let position = 0;

  const newContact = async () =>
    (
      await prisma.contact.create({
        data: { account_id: accountId, name: "Ana", source: "MANUAL" },
      })
    ).id;

  const newDeal = (contactId: string) =>
    prisma.deal.create({
      data: {
        account_id: accountId,
        pipeline_id: pipelineId,
        stage_id: stageId,
        contact_id: contactId,
        position: `a${position++}`,
      },
    });

  const dealsOf = (contactId: string) =>
    prisma.deal.count({ where: { contact_id: contactId } });

  beforeEach(async () => {
    position = 0;
    accountId = (await prisma.account.create({ data: { name: "db spec" } })).id;
    const group = await prisma.pipeline_group.create({
      data: {
        account_id: accountId,
        name: "Geral",
        color: "gray",
        emoji: "🚀",
        position: 0,
      },
    });
    const pipeline = await prisma.pipeline.create({
      data: {
        account_id: accountId,
        group_id: group.id,
        name: "Inbound",
        position: 0,
      },
    });
    pipelineId = pipeline.id;
    stageId = (
      await prisma.pipeline_stage.create({
        data: {
          account_id: accountId,
          pipeline_id: pipelineId,
          name: "Base",
          color: "gray",
          kind: "ENTRY",
          position: 0,
        },
      })
    ).id;
  });

  afterEach(async () => {
    await prisma.account.delete({ where: { id: accountId } });
  });

  it("takes the deals of a contact deleted for good, and only its own", async () => {
    const gone = await newContact();
    const kept = await newContact();
    await newDeal(gone);
    await newDeal(gone);
    await newDeal(kept);

    await prisma.contact.update({
      where: { id: gone },
      data: { deleted_at: new Date() },
    });

    expect(await dealsOf(gone)).toBe(0);
    expect(await dealsOf(kept)).toBe(1);
  });

  it("leaves the deals alone on any other change to the contact", async () => {
    const contact = await newContact();
    await newDeal(contact);
    await prisma.contact.update({
      where: { id: contact },
      data: { name: "Bia" },
    });
    expect(await dealsOf(contact)).toBe(1);
  });

  it("hands every deal of a merged contact to the one that stays", async () => {
    const from = await newContact();
    const into = await newContact();
    const moved = await newDeal(from);
    await newDeal(from);
    await newDeal(into);

    await prisma.$executeRaw`SELECT merge_contacts(${from}, ${into}, NULL)`;

    expect(await dealsOf(from)).toBe(0);
    expect(await dealsOf(into)).toBe(3);
    const after = await prisma.deal.findUniqueOrThrow({
      where: { id: moved.id },
    });
    expect(after.stage_id).toBe(stageId);
    expect(after.position).toBe(moved.position);
  });

  it("never hands deals to a contact deleted while the merge runs", async () => {
    const from = await newContact();
    const into = await newContact();
    await newDeal(from);
    let deleting!: () => void;
    let release!: () => void;
    const deleted = new Promise<void>((resolve) => (deleting = resolve));
    const released = new Promise<void>((resolve) => (release = resolve));
    const deletion = inTransaction(async (tx) => {
      await tx.contact.update({
        where: { id: into },
        data: { deleted_at: new Date() },
      });
      deleting();
      await released;
    });
    await deleted;
    // Prisma sends a raw query only when it is awaited: start it now.
    const merge = Promise.resolve(
      prisma.$executeRaw`SELECT merge_contacts(${from}, ${into}, NULL)`,
    );
    await new Promise((resolve) => setTimeout(resolve, 200));
    release();
    await deletion;
    await merge;

    expect(await dealsOf(from)).toBe(0);
    expect(await dealsOf(into)).toBe(0);
  });

  it("runs two merges into one contact at the same time, every deal kept", async () => {
    const [a, b, into] = [
      await newContact(),
      await newContact(),
      await newContact(),
    ];
    await newDeal(a);
    await newDeal(b);
    await Promise.all(
      [a, b].map((from) =>
        inTransaction(
          (tx) => tx.$executeRaw`SELECT merge_contacts(${from}, ${into}, NULL)`,
        ),
      ),
    );
    expect(await dealsOf(into)).toBe(2);
  });
});
