import {
  SYSTEM_ORIGIN,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import { ListContactsUseCase } from "@modules/contacts/application/use-case/contacts/list-contacts.use-case";
import { prisma } from "@core/database/prisma/prisma-client";
import { parsePhone } from "@modules/contacts/domain/value-object/phone";
import type { ContactFilter } from "@modules/contacts/domain/repository/contacts-repository.interface";
import { PrismaDealsRepository } from "@modules/pipeline/infrastructure/repository/prisma-deals.repository";
import { PrismaPipelineGroupsRepository } from "@modules/pipeline/infrastructure/repository/prisma-pipeline-groups.repository";
import { PrismaPipelinesRepository } from "@modules/pipeline/infrastructure/repository/prisma-pipelines.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { noTestDatabase } from "@test/database";
import { PrismaContactsRepository } from "./prisma-contacts.repository";
import { PrismaTagsRepository } from "./prisma-tags.repository";

describe.skipIf(noTestDatabase)("Prisma contacts and tags (Postgres)", () => {
  const contacts = new PrismaContactsRepository();
  const tags = new PrismaTagsRepository();
  let accountId: string;
  let otherId: string;

  const all: ContactFilter = { tagMatch: "any", email: "any", limit: 50 };
  const create = (
    name: string,
    email: string | null,
    phone: string | null = null,
    tagIds: string[] = [],
    account = accountId,
  ) =>
    contacts.create({
      accountId: account,
      name,
      nameSource: "USER",
      email,
      phone: phone ? parsePhone(phone) : null,
      tagIds,
      source: "MANUAL",
      origin: SYSTEM_ORIGIN,
    });
  const names = async (filter: Partial<ContactFilter>) =>
    (await contacts.list(accountId, { ...all, ...filter })).contacts.map(
      (contact) => contact.name,
    );

  beforeEach(async () => {
    accountId = (await prisma.account.create({ data: { name: "contacts" } }))
      .id;
    otherId = (await prisma.account.create({ data: { name: "other" } })).id;
  });

  afterEach(async () => {
    await prisma.account.deleteMany({
      where: { id: { in: [accountId, otherId] } },
    });
  });

  it("creates a contact and its custom fields together, or neither", async () => {
    const template = await prisma.custom_field_template.create({
      data: {
        account_id: accountId,
        name: "Dados",
        fields: { create: { label: "CPF", type: "TEXT", position: 0 } },
      },
      include: { fields: true },
    });
    await prisma.custom_field_template_version.create({
      data: {
        account_id: accountId,
        template_id: template.id,
        number: 1,
        name: template.name,
        fields: [{ id: template.fields[0]!.id }],
      },
    });
    const createWith = (templateId: string) =>
      contacts.create({
        accountId,
        name: "Ana",
        nameSource: "USER",
        email: "ana@example.com",
        phone: null,
        tagIds: [],
        source: "MANUAL",
        customFields: {
          templateIds: [templateId],
          values: [{ fieldId: template.fields[0]!.id, value: "123" }],
        },
        origin: SYSTEM_ORIGIN,
      });
    await expect(createWith("gone")).rejects.toMatchObject({
      code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_CHANGED,
    });
    expect(
      await prisma.contact.count({ where: { account_id: accountId } }),
    ).toBe(0);
    const { id } = await createWith(template.id);
    expect(
      await prisma.contact_custom_value.findMany({
        where: { contact_id: id },
        select: { value: true },
      }),
    ).toEqual([{ value: "123" }]);
  });

  it("walks 10,000 equal timestamps without gaps, duplicate IDs or repeated totals", async () => {
    await prisma.$executeRaw`
      INSERT INTO contact(account_id,name,source,created_at)
      SELECT ${accountId}, 'Synthetic ' || n, 'MANUAL', TIMESTAMP '2026-01-01'
      FROM generate_series(1,10000) n`;
    const seen = new Set<string>();
    let after: ContactFilter["after"];
    for (let index = 0; index < 200; index++) {
      const page = await contacts.list(accountId, {
        ...all,
        after,
        includeTotal: index === 0,
      });
      expect(page.total).toBe(index === 0 ? 10000 : undefined);
      expect(page.contacts).toHaveLength(50);
      for (const contact of page.contacts) seen.add(contact.id);
      expect(Boolean(page.next)).toBe(index < 199);
      after = page.next ?? undefined;
    }
    expect(seen.size).toBe(10000);
  }, 30000);

  it("searches name, e-mail and any piece of the phone, folded", async () => {
    await create("João Silva", "joao@x.com", "(48) 99102-3381");
    await create("Maria", "maria@acme.com");
    await create("Alheio João", null, "48991023382", [], otherId);

    expect(await names({ search: "joao" })).toEqual(["João Silva"]);
    expect(await names({ search: "ACME" })).toEqual(["Maria"]);
    expect(await names({ search: "9910-23" })).toEqual(["João Silva"]);
    expect(await names({ search: "50%" })).toEqual([]);
  });

  it("filters by tags (any or all), e-mail and creation, with the total", async () => {
    const lead = await tags.create(accountId, { label: "Lead", color: "blue" });
    const vip = await tags.create(accountId, { label: "VIP", color: "red" });
    await create("Ana", "ana@x.com", null, [lead.id, vip.id]);
    await create("Bia", null, "48991023381", [lead.id]);
    await create("Caio", "caio@x.com");

    expect(await names({ tagIds: [lead.id, vip.id] })).toEqual(["Bia", "Ana"]);
    expect(await names({ tagIds: [lead.id, vip.id], tagMatch: "all" })).toEqual(
      ["Ana"],
    );
    expect(await names({ email: "without" })).toEqual(["Bia"]);
    expect(await names({ email: "with" })).toEqual(["Caio", "Ana"]);
    expect(await names({ createdFrom: new Date(Date.now() + 60_000) })).toEqual(
      [],
    );

    const page = await contacts.list(accountId, { ...all, tagIds: [lead.id] });
    expect(page.total).toBe(2);
    expect(page.contacts[0]?.toJSON().tags).toEqual([lead.toJSON()]);
    expect(
      (await tags.list(accountId)).map(({ tag, contactCount }) => [
        tag.label,
        contactCount,
      ]),
    ).toEqual([
      ["Lead", 2],
      ["VIP", 1],
    ]);
  });

  it("filters by the e-mail campaigns a contact was or was not in", async () => {
    const ana = await create("Ana", "ana@x.com");
    const bia = await create("Bia", "bia@x.com");
    const caio = await create("Caio", "caio@x.com");
    const template = await prisma.email_template.create({
      data: {
        account_id: accountId,
        name: "T",
        subject: "S",
        html: "<p>x</p>",
      },
    });
    const campaign = async (
      account: string,
      templateId: string,
      recipients: [string, "QUEUED" | "SENT" | "SKIPPED"][],
    ) => {
      const row = await prisma.email_campaign.create({
        data: { account_id: account, name: "C", template_id: templateId },
      });
      for (const [contactId, status] of recipients) {
        await prisma.email_campaign_recipient.create({
          data: {
            account_id: account,
            campaign_id: row.id,
            contact_id: contactId,
            email: "x@x.com",
            status,
          },
        });
      }
      return row.id;
    };
    const first = await campaign(accountId, template.id, [
      [ana.id, "SENT"],
      [bia.id, "QUEUED"],
      [caio.id, "SKIPPED"],
    ]);
    const second = await campaign(accountId, template.id, [[ana.id, "SENT"]]);
    const otherTemplate = await prisma.email_template.create({
      data: { account_id: otherId, name: "T", subject: "S", html: "<p>x</p>" },
    });
    const foreign = await campaign(otherId, otherTemplate.id, []);

    expect(await names({ campaigns: { participated: [first] } })).toEqual([
      "Bia",
      "Ana",
    ]);
    expect(
      await names({ campaigns: { participated: [first, second] } }),
    ).toEqual(["Ana"]);
    expect(await names({ campaigns: { notParticipated: [second] } })).toEqual([
      "Caio",
      "Bia",
    ]);
    expect(
      await names({
        campaigns: { participated: [first], notParticipated: [second] },
      }),
    ).toEqual(["Bia"]);
    // Bia became Caio: what she was sent is his.
    await prisma.email_campaign_recipient.updateMany({
      where: { campaign_id: first, contact_id: bia.id },
      data: { opened_at: new Date(), clicked_at: new Date() },
    });
    await prisma.contact.update({
      where: { id: bia.id },
      data: { merged_into_id: caio.id, deleted_at: new Date() },
    });
    for (const did of ["participated", "opened", "clicked"] as const) {
      expect(await names({ campaigns: { [did]: [first] } }), did).toEqual(
        did === "participated" ? ["Caio", "Ana"] : ["Caio"],
      );
    }
    expect(await names({ campaigns: { notParticipated: [first] } })).toEqual(
      [],
    );
    // Another account's campaign matches no contact of this one.
    expect(await names({ campaigns: { participated: [foreign] } })).toEqual([]);
    expect(
      (
        await contacts.list(accountId, {
          ...all,
          campaigns: { participated: [first] },
        })
      ).total,
    ).toBe(2);
  });

  it("reads the person's latest Instagram username, and none without one", async () => {
    const ana = await create("Ana", "ana@x.com");
    const bia = await create("Bia", "bia@x.com");
    const identity = (external_id: string, updated_at: Date) =>
      prisma.messaging_identity.create({
        data: {
          account_id: accountId,
          contact_id: ana.id,
          channel: "INSTAGRAM",
          identifier_type: "IG_USERNAME",
          external_id,
          updated_at,
        },
      });
    await identity("ana.old", new Date("2026-01-01T00:00:00Z"));
    await identity("ana.new", new Date("2026-02-01T00:00:00Z"));
    // Another channel's identity is no username.
    await prisma.messaging_identity.create({
      data: {
        account_id: accountId,
        contact_id: bia.id,
        channel: "INSTAGRAM",
        identifier_type: "IGSID",
        scope: "device",
        external_id: "1789",
      },
    });

    expect(
      (await contacts.findById(accountId, ana.id))?.toJSON().instagramUsername,
    ).toBe("ana.new");
    const listed = (await contacts.list(accountId, all)).contacts.map((c) => [
      c.name,
      c.toJSON().instagramUsername,
    ]);
    expect(listed).toEqual(
      expect.arrayContaining([
        ["Ana", "ana.new"],
        ["Bia", null],
      ]),
    );
  });

  it("continues an exact page after a new head and deletion of the cursor row", async () => {
    const list = new ListContactsUseCase(contacts);
    const input = {
      accountId,
      limit: 2,
      email: "any",
      tagMatch: "any",
    } as const;
    await prisma.contact.createMany({
      data: Array.from({ length: 4 }, (_, n) => ({
        name: "original" + n,
        account_id: accountId,
        source: "MANUAL" as const,
        created_at: new Date("2026-01-01T00:00:00Z"),
      })),
    });
    const expected = await list.execute({ ...input, limit: 4 });
    const first = await list.execute(input);
    const cursor = first.nextCursor!;
    await Promise.all([
      create("new", null),
      prisma.contact.delete({ where: { id: first.contacts[1]!.id } }),
    ]);
    const second = await list.execute({
      ...input,
      cursor,
      includeTotal: false,
    });
    expect([...first.contacts, ...second.contacts].map((c) => c.id)).toEqual(
      expected.contacts.map((c) => c.id),
    );
    expect(second.nextCursor).toBeNull();
    expect(second.total).toBeUndefined();
    await expect(
      list.execute({ ...input, accountId: otherId, cursor }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("pages by keyset without skipping or repeating", async () => {
    for (const name of ["A", "B", "C", "D", "E"])
      await create(name, `${name.toLowerCase()}@x.com`);
    const seen: string[] = [];
    let after: ContactFilter["after"];
    do {
      const page = await contacts.list(accountId, { ...all, limit: 2, after });
      expect(page.total).toBe(5);
      seen.push(...page.contacts.map((contact) => contact.name));
      after = page.next ?? undefined;
    } while (after);
    expect(seen).toEqual(["E", "D", "C", "B", "A"]);
  });

  it("keeps an e-mail and a phone to one live contact", async () => {
    await create("Ana", "ana@x.com", "48991023381");
    await expect(create("Bia", "ana@x.com")).rejects.toMatchObject({
      code: ErrorCodes.CONTACT_EMAIL_TAKEN,
    });
    await expect(
      create("Bia", "bia@x.com", "+55 48 99102-3381"),
    ).rejects.toMatchObject({
      code: ErrorCodes.CONTACT_PHONE_TAKEN,
    });
    // Another account is another base.
    await expect(
      create("Ana", "ana@x.com", "48991023381", [], otherId),
    ).resolves.toBeTruthy();
  });

  it("lets one of two concurrent creates have a new phone", async () => {
    const results = await Promise.allSettled([
      create("Ana", "ana@x.com", "48991023381"),
      create("Bia", "bia@x.com", "48991023381"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: ErrorCodes.CONTACT_PHONE_TAKEN },
    });
  });

  it("gives a deleted contact's phone and e-mail to a new one", async () => {
    const ana = await create("Ana", "ana@x.com", "48991023381");
    expect(await contacts.softDelete(accountId, ana.id, SYSTEM_ORIGIN)).toBe(
      true,
    );
    const bia = await create("Bia", "ana@x.com", "48991023381");
    expect(bia.phone?.e164).toBe("+5548991023381");
    expect(await prisma.phone.count({ where: { account_id: accountId } })).toBe(
      1,
    );

    // Deleting is final: Ana is never written again.
    expect(
      await contacts.update(accountId, ana.id, { name: "Ana" }, SYSTEM_ORIGIN),
    ).toBeNull();
  });

  it("changes the phone and the tags, dropping the old number", async () => {
    const lead = await tags.create(accountId, { label: "Lead", color: "blue" });
    const vip = await tags.create(accountId, { label: "VIP", color: "red" });
    const ana = await create("Ana", "ana@x.com", "48991023381", [lead.id]);

    const updated = await contacts.update(
      accountId,
      ana.id,
      {
        phone: parsePhone("+1 650 253 0000"),
        tagIds: [vip.id],
        addTagIds: [lead.id],
      },
      SYSTEM_ORIGIN,
    );
    expect(updated?.toJSON()).toMatchObject({
      phone: { e164: "+16502530000", country: "US" },
      tags: [{ label: "Lead" }, { label: "VIP" }],
    });
    expect(
      await prisma.phone.findMany({
        where: { account_id: accountId },
        select: { e164: true },
      }),
    ).toEqual([{ e164: "+16502530000" }]);
    expect(
      await contacts.update(otherId, ana.id, { name: "X" }, SYSTEM_ORIGIN),
    ).toBeNull();
  });

  it("finds an import's live contact by e-mail, then by phone; a deleted one is nobody's", async () => {
    const ana = await create("Ana", "ana@x.com", "48991023381");
    expect(
      (await contacts.findForImport(accountId, "ana@x.com", null))?.id,
    ).toBe(ana.id);
    expect(
      (await contacts.findForImport(accountId, null, "+5548991023381"))?.id,
    ).toBe(ana.id);
    await contacts.softDelete(accountId, ana.id, SYSTEM_ORIGIN);
    expect(
      await contacts.findForImport(accountId, "ana@x.com", "+5548991023381"),
    ).toBeNull();
    expect(await contacts.findForImport(otherId, "ana@x.com", null)).toBeNull();
  });

  it("never brings back a contact that merged into another", async () => {
    const bia = await create("Bia", "bia@x.com");
    const ana = await create("Ana", "ana@x.com");
    await prisma.contact.update({
      where: { id: ana.id },
      data: { merged_into_id: bia.id, deleted_at: new Date() },
    });
    expect(
      await contacts.findForImport(accountId, "ana@x.com", null),
    ).toBeNull();
  });

  it("tags and deletes in bulk the account's live contacts only", async () => {
    const lead = await tags.create(accountId, { label: "Lead", color: "blue" });
    const ana = await create("Ana", "ana@x.com");
    const bia = await create("Bia", "bia@x.com");
    const theirs = await create("Caio", "caio@x.com", null, [], otherId);
    const ids = [ana.id, bia.id, theirs.id];

    expect(
      await contacts.bulkTag(accountId, ids, "addTag", lead.id, SYSTEM_ORIGIN),
    ).toBe(2);
    expect(
      await contacts.bulkTag(accountId, ids, "addTag", lead.id, SYSTEM_ORIGIN),
    ).toBe(2);
    expect(
      await contacts.bulkTag(
        accountId,
        [ana.id],
        "removeTag",
        lead.id,
        SYSTEM_ORIGIN,
      ),
    ).toBe(1);
    expect(await contacts.bulkDelete(accountId, ids, SYSTEM_ORIGIN)).toBe(2);
    expect(await contacts.findById(otherId, theirs.id)).toBeTruthy();
  });

  it("deletes a contact's chats with it, and only those", async () => {
    const ana = await create("Ana", "ana@x.com");
    const bia = await create("Bia", "bia@x.com");
    const device = await prisma.device.create({
      data: { account_id: accountId, name: "d", signing_secret: "s" },
    });
    const chatOf = (contactId: string, jid: string) =>
      prisma.chat.create({
        data: {
          account_id: accountId,
          device_id: device.id,
          jid,
          contact_id: contactId,
        },
        select: { id: true },
      });
    const anas = await chatOf(ana.id, "1@lid");
    const bias = await chatOf(bia.id, "2@lid");

    expect(await contacts.softDelete(accountId, ana.id, SYSTEM_ORIGIN)).toBe(
      true,
    );
    const deleted = await prisma.chat.findMany({
      where: { id: { in: [anas.id, bias.id] }, deleted_at: { not: null } },
      select: { id: true },
    });
    expect(deleted).toEqual([{ id: anas.id }]);
    expect(
      await prisma.account_event.findMany({
        where: { account_id: accountId, type: "chat.deleted" },
        select: { chat_id: true, contact_id: true, payload: true },
      }),
    ).toEqual([
      {
        chat_id: anas.id,
        contact_id: ana.id,
        payload: {
          chatId: anas.id,
          channel: "WHATSAPP",
          deviceId: device.id,
          isGroup: false,
        },
      },
    ]);
  });

  describe("what it leaves in the account's log", () => {
    const origin = { ...userOrigin("u-1"), batchId: "batch" };
    const lines = async (since = 0) =>
      (
        await prisma.account_event.findMany({
          where: { account_id: accountId },
          orderBy: [{ created_at: "asc" }, { type: "asc" }],
        })
      )
        .slice(since)
        .map(({ type, contact_id, payload }) => [type, contact_id, payload]);
    const newTag = async (label: string) => {
      const { id } = await tags.create(accountId, { label, color: "blue" });
      return { id, label };
    };

    it("the creation, and which fields and tags an edit changed, never what they say", async () => {
      const [vip, cold] = [await newTag("VIP"), await newTag("Frio")];
      const ana = await create("Ana", "ana@x.com", null, [vip.id]);
      const edit = (changes: Parameters<typeof contacts.update>[2]) =>
        contacts.update(accountId, ana.id, changes, origin);
      await edit({ name: "Ana", email: "ana@x.com", tagIds: [vip.id] });
      await edit({
        name: "Ana Souza",
        phone: parsePhone("+5548991023381"),
        tagIds: [cold.id],
      });
      await edit({ email: null, addTagIds: [cold.id] });

      expect(await lines()).toEqual([
        ["contact.created", ana.id, { source: "MANUAL" }],
        ["contact.tagged", ana.id, { tags: [cold] }],
        ["contact.untagged", ana.id, { tags: [vip] }],
        ["contact.updated", ana.id, { fields: ["name", "phone"] }],
        ["contact.updated", ana.id, { fields: ["email"] }],
      ]);
      expect(
        await prisma.account_event.findFirst({
          where: { account_id: accountId, type: "contact.tagged" },
        }),
      ).toMatchObject({
        actor_user_id: "u-1",
        source: "dashboard",
        batch_id: "batch",
        contact_id: ana.id,
      });
    });

    it("a line for each contact a mass tag really changed", async () => {
      const vip = await newTag("VIP");
      const [ana, bia, theirs] = [
        await create("Ana", null, null, [vip.id]),
        await create("Bia", null),
        await create("Caio", null, null, [], otherId),
      ];
      const ids = [ana.id, bia.id, theirs.id];
      const bulk = (action: "addTag" | "removeTag", tagId = vip.id) =>
        contacts.bulkTag(accountId, ids, action, tagId, origin);
      expect(await bulk("addTag")).toBe(2);
      expect(await lines(2)).toEqual([
        ["contact.tagged", bia.id, { tags: [vip] }],
      ]);
      expect(await bulk("removeTag")).toBe(2);
      expect(await bulk("removeTag")).toBe(0);
      expect(await bulk("addTag", "gone")).toBe(0);
      expect((await lines(3)).map(([type, id]) => [type, id]).sort()).toEqual(
        [
          ["contact.untagged", ana.id],
          ["contact.untagged", bia.id],
        ].sort(),
      );
    });

    it("the deals that go with a deleted contact, and then the contact", async () => {
      const [ana, bia] = [await create("Ana", null), await create("Bia", null)];
      const { pipeline, stages } = await new PrismaPipelinesRepository().create(
        accountId,
        {
          groupId: (
            await new PrismaPipelineGroupsRepository().ensureDefault(accountId)
          ).id,
          name: "Inbound",
        },
      );
      const deals = new PrismaDealsRepository();
      const deal = async (contactId: string) =>
        (await deals.create(accountId, {
          pipelineId: pipeline.id,
          stageId: stages[0]!.id,
          contactId,
          tagIds: [],
        }))!;
      const removed = await deal(ana.id);
      await deal(bia.id);

      expect(
        await contacts.bulkDelete(accountId, [ana.id, "gone"], origin),
      ).toBe(1);
      expect(await contacts.softDelete(accountId, ana.id, origin)).toBe(false);
      expect(await contacts.softDelete(otherId, bia.id, origin)).toBe(false);

      expect((await lines(2)).sort()).toEqual([
        ["contact.deleted", ana.id, {}],
        [
          "deal.removed",
          ana.id,
          { pipelineName: "Inbound", stageName: stages[0]!.name },
        ],
      ]);
      expect(
        await prisma.account_event.findFirst({
          where: { account_id: accountId, type: "deal.removed" },
        }),
      ).toMatchObject({
        deal_id: removed.id,
        pipeline_id: pipeline.id,
        actor_user_id: "u-1",
        batch_id: "batch",
      });
    });
  });

  it("keeps a label to one tag per account, whatever its case", async () => {
    const lead = await tags.create(accountId, { label: "Lead", color: "blue" });
    await expect(
      tags.create(accountId, { label: "LEAD", color: "red" }),
    ).rejects.toMatchObject({ code: ErrorCodes.TAG_LABEL_TAKEN });
    const vip = await tags.create(accountId, { label: "VIP", color: "red" });
    await expect(
      tags.update(accountId, vip.id, { label: "lead" }),
    ).rejects.toMatchObject({ code: ErrorCodes.TAG_LABEL_TAKEN });
    expect(await tags.update(otherId, vip.id, { color: "gray" })).toBeNull();

    const found = await tags.findOrCreateByLabels(
      accountId,
      ["lead", "Novo", "Outro"],
      "gray",
      1,
    );
    expect(found.map((tag) => tag.id)).toContain(lead.id);
    expect(found.map((tag) => tag.label).sort()).toEqual(["Lead", "Novo"]);
    expect(await tags.delete(otherId, lead.id)).toBe(false);
    expect(await tags.delete(accountId, lead.id)).toBe(true);
  });
});
