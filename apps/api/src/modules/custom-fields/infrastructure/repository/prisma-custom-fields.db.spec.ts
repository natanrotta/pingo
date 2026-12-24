import type { CustomFieldValue } from "@pingo/shared-types";
import {
  type CustomValue,
  replaceCustomFields,
} from "@core/database/custom-field-tables";
import { prisma } from "@core/database/prisma/prisma-client";
import { inTransaction } from "@core/database/transaction";
import type { CustomFieldTemplate } from "@modules/custom-fields/domain/entity/custom-field-template.entity";
import type { CustomFieldTemplateData } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import type { RecordRef } from "@modules/custom-fields/domain/repository/record-custom-fields-repository.interface";
import {
  type FieldDraft,
  planFields,
} from "@modules/custom-fields/domain/value-object/custom-field-plan";
import type { RecordKind } from "@modules/custom-fields/domain/value-object/record-kind";
import { ErrorCodes } from "@shared/error/error-codes";
import { noTestDatabase } from "@test/database";
import { PrismaCustomFieldTemplatesRepository } from "./prisma-custom-field-templates.repository";
import { PrismaRecordCustomFieldsRepository } from "./prisma-record-custom-fields.repository";

describe.skipIf(noTestDatabase)("custom fields (Postgres)", () => {
  const templates = new PrismaCustomFieldTemplatesRepository();
  const records = new PrismaRecordCustomFieldsRepository();
  let accountId: string;
  let otherAccountId: string;

  const draft = (overrides: Partial<FieldDraft> = {}): FieldDraft => ({
    label: "Campo",
    type: "TEXT",
    options: [],
    isRequired: false,
    defaultValue: null,
    ...overrides,
  });
  const data = (
    overrides: Partial<CustomFieldTemplateData> = {},
  ): CustomFieldTemplateData => ({
    name: `Modelo ${Math.random()}`,
    description: null,
    appliesToContacts: false,
    appliesToDeals: false,
    ...overrides,
  });
  const newTemplate = (
    overrides: Partial<CustomFieldTemplateData> = {},
    drafts: Partial<FieldDraft>[] = [{}],
    account = accountId,
  ) =>
    templates.create(
      account,
      data(overrides),
      planFields([], drafts.map(draft)),
    );
  const save = (
    template: CustomFieldTemplate,
    drafts: FieldDraft[],
    readAt = template.updatedAt,
  ) =>
    templates.update(
      accountId,
      template.id,
      readAt,
      data({ name: template.name }),
      planFields(template.allFields, drafts),
    );

  const newContact = async (account = accountId): Promise<RecordRef> => ({
    kind: "contact",
    accountId: account,
    id: (
      await prisma.contact.create({
        data: { account_id: account, name: "Ana", source: "MANUAL" },
      })
    ).id,
  });
  const newDeal = async (): Promise<RecordRef> => {
    const contact = await newContact();
    const group = await prisma.pipeline_group.create({
      data: {
        account_id: accountId,
        name: contact.id,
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
    const stage = await prisma.pipeline_stage.create({
      data: {
        account_id: accountId,
        pipeline_id: pipeline.id,
        name: "Base",
        color: "gray",
        kind: "ENTRY",
        position: 0,
      },
    });
    const deal = await prisma.deal.create({
      data: {
        account_id: accountId,
        pipeline_id: pipeline.id,
        stage_id: stage.id,
        contact_id: contact.id,
        position: "a0",
      },
    });
    return { kind: "deal", accountId, id: deal.id };
  };
  const newRecord = (kind: RecordKind) =>
    kind === "contact" ? newContact() : newDeal();

  const answer = (
    record: RecordRef,
    template: CustomFieldTemplate,
    value: CustomFieldValue | null,
  ) => {
    const [field] = template.fields;
    return records.saveValues(record, [
      { fieldId: field!.id, type: field!.type, value },
    ]);
  };
  const shown = async (record: RecordRef) => {
    const found = (await records.find(record))!;
    return {
      ids: found.templates.map(({ id }) => id),
      values: [...found.values.values()],
    };
  };

  beforeEach(async () => {
    const create = (name: string) => prisma.account.create({ data: { name } });
    accountId = (await create("db spec")).id;
    otherAccountId = (await create("other")).id;
  });

  afterEach(() =>
    prisma.account.deleteMany({
      where: { id: { in: [accountId, otherAccountId] } },
    }),
  );

  describe("templates", () => {
    it("keeps one name per account, whatever its case, until it is deleted", async () => {
      const first = await newTemplate({ name: "Dados" });
      const taken = { code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_NAME_TAKEN };
      await expect(newTemplate({ name: "DADOS" })).rejects.toMatchObject(taken);
      await newTemplate({ name: "Dados" }, [{}], otherAccountId);
      expect(await templates.delete(accountId, first.id)).toBe(true);
      expect(await templates.delete(accountId, first.id)).toBe(false);
      await newTemplate({ name: "dados" });
    });

    it("saves order, new fields and deletions in one go", async () => {
      const created = await newTemplate({}, [{ label: "A" }, { label: "B" }]);
      const [a, b] = created.fields;
      const saved = await save(created, [
        draft({ id: b!.id, label: "B2" }),
        draft({ label: "C", type: "NUMBER", defaultValue: 0 }),
      ]);
      expect(saved!.fields).toMatchObject([
        { id: b!.id, label: "B2" },
        { label: "C", type: "NUMBER", defaultValue: 0 },
      ]);
      expect(saved!.allFields.find(({ id }) => id === a!.id)?.isDeleted).toBe(
        true,
      );
    });

    it("lets one of two saves of the same version through", async () => {
      const template = await newTemplate();
      const [field] = template.fields;
      const results = await Promise.allSettled(
        ["X", "Y"].map((label) =>
          save(template, [draft({ id: field!.id, label })]),
        ),
      );
      const refused = results.filter(({ status }) => status === "rejected");
      expect(refused).toHaveLength(1);
      expect(refused[0]).toMatchObject({
        reason: { code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_CHANGED },
      });
    });

    it("waits for a contact being born with the default of a field it retypes", async () => {
      const template = await newTemplate({ appliesToContacts: true }, [
        { defaultValue: "abc" },
      ]);
      const { id } = template.fields[0]!;
      let saving: Promise<unknown> = Promise.resolve();
      await prisma.$transaction(async (tx) => {
        await tx.contact.create({
          data: { account_id: accountId, name: "Ana", source: "MANUAL" },
        });
        saving = save(template, [draft({ id, type: "NUMBER" })]).catch(
          (error: unknown) => error,
        );
        await new Promise((resolve) => setTimeout(resolve, 200));
      });
      expect(await saving).toMatchObject({
        code: ErrorCodes.CUSTOM_FIELD_TYPE_LOCKED,
      });
    });

    it.each(["contact", "deal"] as const)(
      "keeps the type of a field a %s answered",
      async (kind) => {
        const template = await newTemplate();
        const record = await newRecord(kind);
        await records.link(record, template.id);
        await answer(record, template, "x");
        const { id } = template.fields[0]!;
        const retyped = [draft({ id, type: "NUMBER" })];
        await expect(save(template, retyped)).rejects.toMatchObject({
          code: ErrorCodes.CUSTOM_FIELD_TYPE_LOCKED,
        });
        expect(await templates.usage(accountId, template.id)).toEqual({
          answers: new Map([[id, 1]]),
          contactCount: kind === "contact" ? 1 : 0,
          dealCount: kind === "deal" ? 1 : 0,
        });
        await answer(record, template, null);
        await expect(save(template, retyped)).resolves.toBeTruthy();
      },
    );

    it("gives a new contact at most five templates", async () => {
      for (let i = 0; i < 5; i++)
        await newTemplate({ appliesToContacts: true });
      await expect(
        newTemplate({ appliesToContacts: true }),
      ).rejects.toMatchObject({ code: ErrorCodes.CUSTOM_FIELD_RECORD_LIMIT });
      await newTemplate({ appliesToDeals: true });
    });

    it("neither reads nor changes another account's", async () => {
      const { id, updatedAt } = await newTemplate();
      expect(await templates.findByIds(otherAccountId, [id])).toEqual([]);
      expect(await templates.delete(otherAccountId, id)).toBe(false);
      expect(
        await templates.update(
          otherAccountId,
          id,
          updatedAt,
          data(),
          planFields([], [draft()]),
        ),
      ).toBeNull();
    });
  });

  describe.each(["contact", "deal"] as const)("on a %s", (kind) => {
    const applies = {
      contact: { appliesToContacts: true },
      deal: { appliesToDeals: true },
    }[kind];

    it("gives every new one the templates that apply, with their defaults", async () => {
      const own = await newTemplate(applies, [
        { type: "NUMBER", defaultValue: 0 },
        {},
      ]);
      await newTemplate();
      const deleted = await newTemplate(applies, [{ defaultValue: "x" }]);
      await templates.delete(accountId, deleted.id);
      await newTemplate(applies, [{ defaultValue: "x" }], otherAccountId);
      expect(await shown(await newRecord(kind))).toEqual({
        ids: [own.id],
        values: [0],
      });
    });

    it("links with the defaults once, and keeps the answers off and on", async () => {
      const record = await newRecord(kind);
      const template = await newTemplate({}, [{ defaultValue: "padrão" }]);
      await records.link(record, template.id);
      expect((await shown(record)).values).toEqual(["padrão"]);
      await answer(record, template, null);
      await records.link(record, template.id);
      expect((await shown(record)).values).toEqual([]);
      await answer(record, template, "meu");
      await records.unlink(record, template.id);
      expect((await shown(record)).ids).toEqual([]);
      await records.link(record, template.id);
      expect(await shown(record)).toEqual({
        ids: [template.id],
        values: ["meu"],
      });
    });

    it("holds at most five, even when two links race", async () => {
      const record = await newRecord(kind);
      const all: CustomFieldTemplate[] = [];
      for (let i = 0; i < 6; i++) all.push(await newTemplate());
      for (const { id } of all.slice(0, 4)) await records.link(record, id);
      const results = await Promise.allSettled(
        all.slice(4).map(({ id }) => records.link(record, id)),
      );
      expect(results.map(({ status }) => status).sort()).toEqual([
        "fulfilled",
        "rejected",
      ]);
      expect((await shown(record)).ids).toHaveLength(5);
    });

    it("refuses an answer checked against an older field", async () => {
      const record = await newRecord(kind);
      const template = await newTemplate();
      await records.link(record, template.id);
      await save(template, [
        draft({ id: template.fields[0]!.id, type: "NUMBER" }),
      ]);
      await expect(answer(record, template, "x")).rejects.toMatchObject({
        code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_CHANGED,
      });
    });

    it("is born with exactly the templates picked, in their order, or not at all", async () => {
      await newTemplate(applies, [{ defaultValue: "x" }]);
      const [first, second] = [await newTemplate(), await newTemplate()];
      const values: CustomValue[] = [
        { fieldId: first.fields[0]!.id, type: "TEXT", value: "oi" },
      ];
      const record = await newRecord(kind);
      const replace = (templateIds: string[]) =>
        inTransaction((tx) =>
          replaceCustomFields(tx, record, { templateIds, values }),
        );
      await replace([second.id, first.id]);
      const wanted = { ids: [second.id, first.id], values: ["oi"] };
      expect(await shown(record)).toEqual(wanted);

      await templates.delete(accountId, second.id);
      await expect(replace([second.id, first.id])).rejects.toMatchObject({
        code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_CHANGED,
      });
      expect(await shown(record)).toEqual({ ids: [first.id], values: ["oi"] });
    });

    it("is out of reach of another account", async () => {
      const record = await newRecord(kind);
      const template = await newTemplate();
      const foreign = { ...record, accountId: otherAccountId };
      expect(await records.find(foreign)).toBeNull();
      expect(await records.link(foreign, template.id)).toBe(false);
      expect(await records.unlink(foreign, template.id)).toBe(false);
      expect(await records.saveValues(foreign, [])).toBe(false);
      const theirs = await newTemplate({}, [{}], otherAccountId);
      await expect(records.link(record, theirs.id)).rejects.toMatchObject({
        code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_NOT_FOUND,
      });
    });
  });

  describe("when a contact goes", () => {
    const stored = async ({ id }: RecordRef) => [
      await prisma.contact_custom_template.count({ where: { contact_id: id } }),
      await prisma.contact_custom_value.count({ where: { contact_id: id } }),
    ];

    it("erases its links and answers", async () => {
      const template = await newTemplate({}, [{ defaultValue: "x" }]);
      const contact = await newContact();
      await records.link(contact, template.id);
      expect(await stored(contact)).toEqual([1, 1]);
      await prisma.contact.update({
        where: { id: contact.id },
        data: { deleted_at: new Date() },
      });
      expect(await stored(contact)).toEqual([0, 0]);
      expect(await records.find(contact)).toBeNull();
    });

    it("hands them to the contact it is merged into, whose answers win", async () => {
      const [both, only] = [await newTemplate(), await newTemplate()];
      const [from, into] = [await newContact(), await newContact()];
      await records.link(from, both.id);
      await records.link(from, only.id);
      await records.link(into, both.id);
      await answer(from, both, "dele");
      await answer(from, only, "único");
      await answer(into, both, "meu");
      await prisma.$executeRaw`SELECT merge_contacts(${from.id}, ${into.id}, NULL)`;
      const { values, templates: linked } = (await records.find(into))!;
      expect(linked).toHaveLength(2);
      expect(values.get(both.fields[0]!.id)).toBe("meu");
      expect(values.get(only.fields[0]!.id)).toBe("único");
      expect(await stored(from)).toEqual([0, 0]);
    });

    it("prefers a typed answer to an untouched default or a hidden one", async () => {
      const auto = await newTemplate({}, [{ defaultValue: "não" }]);
      const hidden = await newTemplate();
      const [from, into] = [await newContact(), await newContact()];
      for (const contact of [from, into])
        for (const template of [auto, hidden])
          await records.link(contact, template.id);
      await answer(from, auto, "sim");
      await answer(from, hidden, "à vista");
      await answer(into, hidden, "escondido");
      await records.unlink(into, hidden.id);
      await prisma.$executeRaw`SELECT merge_contacts(${from.id}, ${into.id}, NULL)`;
      const { values } = (await records.find(into))!;
      expect(values.get(auto.fields[0]!.id)).toBe("sim");
      expect(values.get(hidden.fields[0]!.id)).toBe("à vista");
    });
  });
});
