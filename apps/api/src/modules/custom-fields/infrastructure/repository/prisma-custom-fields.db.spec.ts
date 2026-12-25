import {
  SYSTEM_ORIGIN,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import { BulkTemplateUseCase } from "@modules/custom-fields/application/use-case/records/bulk-template.use-case";
import { randomUUID } from "node:crypto";
import {
  type CustomFieldValue,
  MAX_CUSTOM_TEMPLATES_PER_ACCOUNT,
} from "@pingo/shared-types";
import {
  customFieldTables,
  type CustomValue,
  replaceCustomFields,
} from "@core/database/custom-field-tables";
import { prisma } from "@core/database/prisma/prisma-client";
import { inTransaction } from "@core/database/transaction";
import {
  type CustomField,
  type CustomFieldTemplate,
  UNUSED,
} from "@modules/custom-fields/domain/entity/custom-field-template.entity";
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
    { isRollout = false, name = template.name } = {},
  ) =>
    templates.update(accountId, template.id, template.updatedAt, {
      data: data({ name }),
      plan: planFields(template.allFields, drafts),
      isNewVersion: true,
      isRollout,
    });
  /** The field as a save sends it back, unchanged. */
  const keep = (
    { id, label, type, options, isRequired, defaultValue }: CustomField,
    changes: Partial<FieldDraft> = {},
  ) =>
    draft({ id, label, type, options, isRequired, defaultValue, ...changes });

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
        name: contact.id,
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
    return records.saveValues(
      record,
      [{ fieldId: field!.id, value }],
      SYSTEM_ORIGIN,
    );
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

    it("waits for a contact being born, which keeps the version it is born with", async () => {
      const template = await newTemplate({ appliesToContacts: true }, [
        { defaultValue: "abc" },
      ]);
      let saving: Promise<unknown> = Promise.resolve();
      const id = await prisma.$transaction(async (tx) => {
        const contact = await tx.contact.create({
          data: { account_id: accountId, name: "Ana", source: "MANUAL" },
        });
        saving = save(template, [draft({ label: "Outro" })]);
        await new Promise((resolve) => setTimeout(resolve, 200));
        return contact.id;
      });
      await saving;
      const found = await records.find({ kind: "contact", accountId, id });
      expect(found!.templates[0]).toMatchObject({
        isOutdated: true,
        fields: [{ label: "Campo" }, { label: "Outro", isArchived: true }],
      });
      expect([...found!.values.values()]).toEqual(["abc"]);
    });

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
        await templates.update(otherAccountId, id, updatedAt, {
          data: data(),
          plan: planFields([], [draft()]),
          isNewVersion: true,
          isRollout: true,
        }),
      ).toBeNull();
      expect(await templates.setArchived(otherAccountId, id, true)).toBe(false);
      expect(await templates.startRollout(otherAccountId, id)).toBe(false);
      await templates.delete(accountId, id);
      expect(await templates.erasureTurn(otherAccountId, id, 9)).toEqual({
        erased: 0,
        isPending: false,
      });
      expect(await templates.rolloutsInternal()).not.toContainEqual(
        expect.objectContaining({ id }),
      );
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
      const archived = await newTemplate(applies, [{ defaultValue: "x" }]);
      await templates.setArchived(accountId, archived.id, true);
      await newTemplate(applies, [{ defaultValue: "x" }], otherAccountId);
      expect(await shown(await newRecord(kind))).toEqual({
        ids: [own.id],
        values: [0],
      });
    });

    it("links with the defaults once, and keeps the answers off and on", async () => {
      const record = await newRecord(kind);
      const template = await newTemplate({}, [{ defaultValue: "padrão" }]);
      await records.link(record, template.id, SYSTEM_ORIGIN);
      expect((await shown(record)).values).toEqual(["padrão"]);
      await answer(record, template, null);
      await records.link(record, template.id, SYSTEM_ORIGIN);
      expect((await shown(record)).values).toEqual([]);
      await answer(record, template, "meu");
      await records.unlink(record, template.id, SYSTEM_ORIGIN);
      expect((await shown(record)).ids).toEqual([]);
      await records.link(record, template.id, SYSTEM_ORIGIN);
      expect(await shown(record)).toEqual({
        ids: [template.id],
        values: ["meu"],
      });
    });

    it("links in bulk around a full record and restores answers after bulk unlink", async () => {
      const a = await newRecord(kind);
      const b = await newRecord(kind);
      const full = await newRecord(kind);
      for (let i = 0; i < 5; i++)
        await records.link(full, (await newTemplate()).id, SYSTEM_ORIGIN);
      const template = await newTemplate();
      const bulk = new BulkTemplateUseCase(records);
      const batch = {
        accountId,
        kind,
        templateId: template.id,
        ids: [a.id, full.id, b.id],
      };
      expect(
        await bulk.execute({ ...batch, action: "link", origin: SYSTEM_ORIGIN }),
      ).toEqual({
        succeeded: 2,
        failed: [{ id: full.id, code: "CUSTOM_FIELD_RECORD_LIMIT" }],
      });
      await answer(a, template, "Resposta");
      await bulk.execute({ ...batch, action: "unlink", origin: SYSTEM_ORIGIN });
      expect((await shown(a)).ids).toEqual([]);
      expect((await shown(b)).ids).toEqual([]);
      await bulk.execute({ ...batch, action: "link", origin: SYSTEM_ORIGIN });
      expect((await shown(a)).values).toEqual(["Resposta"]);
    });

    it("holds at most five, even when two links race", async () => {
      const record = await newRecord(kind);
      const all: CustomFieldTemplate[] = [];
      for (let i = 0; i < 6; i++) all.push(await newTemplate());
      for (const { id } of all.slice(0, 4))
        await records.link(record, id, SYSTEM_ORIGIN);
      const results = await Promise.allSettled(
        all.slice(4).map(({ id }) => records.link(record, id, SYSTEM_ORIGIN)),
      );
      expect(results.map(({ status }) => status).sort()).toEqual([
        "fulfilled",
        "rejected",
      ]);
      expect((await shown(record)).ids).toHaveLength(5);
    });

    it("keeps its version when the template is saved, until it is moved to the last one", async () => {
      const record = await newRecord(kind);
      const template = await newTemplate({ name: `Antes ${kind}` }, [
        { label: "A" },
        { label: "B" },
      ]);
      const [a, b] = template.fields;
      await records.link(record, template.id, SYSTEM_ORIGIN);
      await answer(record, template, "x");
      const saved = await save(
        template,
        [
          draft({ label: "C", defaultValue: "novo" }),
          keep(b!, { type: "NUMBER" }),
        ],
        { name: `Depois ${kind}` },
      );
      const [before] = (await records.find(record))!.templates;
      expect(before).toMatchObject({
        name: `Antes ${kind}`,
        isOutdated: true,
      });
      expect(before!.fields.filter((field) => !field.isArchived)).toMatchObject(
        [
          { id: a!.id, label: "A" },
          { id: b!.id, type: "TEXT" },
        ],
      );
      // What it has can still be answered, though it left the template.
      await answer(record, template, "y");
      expect(await templates.usage(accountId, template.id)).toMatchObject({
        outdatedCount: 1,
        unlinkedCount: 0,
      });

      await records.upgrade(record, template.id, SYSTEM_ORIGIN);
      const { templates: linked, values } = (await records.find(record))!;
      expect(linked[0]).toMatchObject({
        name: `Depois ${kind}`,
        isOutdated: false,
      });
      const [c, retyped] = saved!.fields;
      expect(retyped!.id).not.toBe(b!.id);
      expect(
        linked[0]!.fields
          .filter((field) => !field.isArchived)
          .map(({ id }) => id),
      ).toEqual([c!.id, retyped!.id]);
      // The new field comes blank and the old answer is where it was.
      expect([...values]).toEqual([[a!.id, "y"]]);
    });

    it("refuses an answer to a field it no longer shows", async () => {
      const record = await newRecord(kind);
      const template = await newTemplate();
      const changed = { code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_CHANGED };
      await records.link(record, template.id, SYSTEM_ORIGIN);
      const [field] = template.fields;
      await records.hideField(record, template.id, field!.id, SYSTEM_ORIGIN);
      await expect(answer(record, template, "x")).rejects.toMatchObject(
        changed,
      );
      await records.unlink(record, template.id, SYSTEM_ORIGIN);
      await records.link(record, template.id, SYSTEM_ORIGIN);
      await answer(record, template, "x");
      await save(template, [draft()]);
      await records.upgrade(record, template.id, SYSTEM_ORIGIN);
      await expect(answer(record, template, "z")).rejects.toMatchObject(
        changed,
      );
    });

    it("loses one field alone, whose answer comes back with a new link", async () => {
      const [record, other] = [await newRecord(kind), await newRecord(kind)];
      const template = await newTemplate({}, [{}, {}]);
      const [field] = template.fields;
      for (const each of [record, other]) {
        await records.link(each, template.id, SYSTEM_ORIGIN);
        await answer(each, template, "x");
      }
      await records.hideField(record, template.id, field!.id, SYSTEM_ORIGIN);
      const idsOf = async (each: RecordRef) =>
        (await records.find(each))!.templates[0]!.fields.map(({ id }) => id);
      expect(await idsOf(record)).toEqual([template.fields[1]!.id]);
      expect(await idsOf(other)).toHaveLength(2);
      await expect(
        records.hideField(record, template.id, "gone", SYSTEM_ORIGIN),
      ).rejects.toMatchObject({ code: ErrorCodes.CUSTOM_FIELD_NOT_FOUND });
      await records.unlink(record, template.id, SYSTEM_ORIGIN);
      await expect(
        records.hideField(record, template.id, field!.id, SYSTEM_ORIGIN),
      ).rejects.toMatchObject({
        code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_NOT_FOUND,
      });
      await records.link(record, template.id, SYSTEM_ORIGIN);
      expect(await idsOf(record)).toHaveLength(2);
      expect((await shown(record)).values).toEqual(["x"]);
    });

    it("gets the last version in turns, when the save asks for it", async () => {
      const template = await newTemplate();
      const all: RecordRef[] = [];
      for (let i = 0; i < 3; i++) {
        const record = await newRecord(kind);
        await records.link(record, template.id, SYSTEM_ORIGIN);
        all.push(record);
      }
      const gone = await newRecord(kind);
      await records.link(gone, template.id, SYSTEM_ORIGIN);
      await records.unlink(gone, template.id, SYSTEM_ORIGIN);
      const saved = await save(template, [keep(template.fields[0]!), draft()], {
        isRollout: true,
      });
      expect(saved!.toDetail(UNUSED).rollout).toBe("RUNNING");
      expect(await templates.rolloutsInternal()).toContainEqual({
        accountId,
        id: template.id,
      });
      const turn = () => templates.rolloutTurn(accountId, template.id, 2);
      expect(await turn()).toEqual({ moved: 2, isPending: true });
      expect(await turn()).toEqual({ moved: 1, isPending: false });
      expect(await turn()).toEqual({ moved: 0, isPending: false });
      for (const record of all)
        expect((await records.find(record))!.templates[0]).toMatchObject({
          isOutdated: false,
          fields: [{}, {}],
        });
      const [now] = await templates.findByIds(accountId, [template.id]);
      expect(now!.toDetail(UNUSED).rollout).toBeNull();
      // A rollout is not a change somebody else made.
      expect(now!.updatedAt).toEqual(saved!.updatedAt);
    });

    it("does not take to the records, by a retry, a save made for new links only", async () => {
      const template = await newTemplate();
      const record = await newRecord(kind);
      await records.link(record, template.id, SYSTEM_ORIGIN);
      const second = await save(template, [draft({ label: "Segunda" })], {
        isRollout: true,
      });
      await save(second!, [draft({ label: "Terceira" })]);
      await templates.failRollout(accountId, template.id);
      const rollout = async () =>
        (await templates.findByIds(accountId, [template.id]))[0]!.toDetail(
          UNUSED,
        ).rollout;
      const turn = () => templates.rolloutTurn(accountId, template.id, 500);
      const labels = async () =>
        (await records.find(record))!.templates[0]!.fields.flatMap((field) =>
          field.isArchived ? [] : [field.label],
        );
      expect(await rollout()).toBe("FAILED");
      expect(await turn()).toEqual({ moved: 0, isPending: false });

      await templates.startRollout(accountId, template.id);
      await turn();
      expect(await labels()).toEqual(["Segunda"]);
      expect(await rollout()).toBeNull();
      // Asked for again, it is the last one.
      await templates.startRollout(accountId, template.id);
      await turn();
      expect(await labels()).toEqual(["Terceira"]);
    });

    it("goes on to the newer version, asked for while a turn was running", async () => {
      const template = await newTemplate();
      const record = await newRecord(kind);
      await records.link(record, template.id, SYSTEM_ORIGIN);
      const second = await save(template, [draft()], { isRollout: true });
      const turn = () => templates.rolloutTurn(accountId, template.id, 500);
      let first: ReturnType<typeof turn>;
      await prisma.$transaction(async (tx) => {
        // The turn has moved the records, and waits here to end the rollout.
        await tx.$queryRaw`
          SELECT 1 FROM custom_field_template WHERE id = ${template.id} FOR UPDATE`;
        first = turn();
        await vi.waitFor(async () =>
          expect((await records.find(record))!.templates[0]!.isOutdated).toBe(
            false,
          ),
        );
        await tx.$executeRaw`
          UPDATE custom_field_template SET version = 3, rollout_version = 3
          WHERE id = ${template.id}`;
        await tx.custom_field_template_version.create({
          data: {
            template_id: template.id,
            account_id: accountId,
            number: 3,
            name: second!.name,
            fields: [],
          },
        });
      });
      expect(await first!).toEqual({ moved: 1, isPending: true });
      expect(await turn()).toEqual({ moved: 1, isPending: false });
      expect((await records.find(record))!.templates[0]!.isOutdated).toBe(
        false,
      );
    });

    it("leaves a record somebody is writing for the next turn", async () => {
      const template = await newTemplate();
      const record = await newRecord(kind);
      await records.link(record, template.id, SYSTEM_ORIGIN);
      await save(template, [draft()], { isRollout: true });
      const turn = () => templates.rolloutTurn(accountId, template.id, 500);
      await prisma.$transaction(async (tx) => {
        await customFieldTables(tx, record).setLink(template.id, {
          created_at: new Date(),
        });
        expect(await turn()).toEqual({ moved: 0, isPending: true });
      });
      expect(await turn()).toEqual({ moved: 1, isPending: false });
    });

    it("hides an archived template, whose answers are back with it", async () => {
      const template = await newTemplate(applies);
      const record = await newRecord(kind);
      await answer(record, template, "x");
      const before = await shown(record);
      expect(before.ids).toEqual([template.id]);
      await templates.setArchived(accountId, template.id, true);
      expect((await records.find(record))!.templates).toEqual([]);
      await expect(answer(record, template, "y")).rejects.toMatchObject({
        code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_CHANGED,
      });
      const later = await newRecord(kind);
      expect((await shown(later)).ids).toEqual([]);
      const archived = { code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_ARCHIVED };
      for (const each of [record, later])
        await expect(
          records.link(each, template.id, SYSTEM_ORIGIN),
        ).rejects.toMatchObject(archived);
      const [now] = await templates.findByIds(accountId, [template.id]);
      await expect(save(now!, [draft()])).rejects.toMatchObject(archived);
      // From a screen opened before.
      await expect(
        records.unlink(record, template.id, SYSTEM_ORIGIN),
      ).rejects.toMatchObject(archived);
      await templates.setArchived(accountId, template.id, false);
      expect(await shown(record)).toEqual(before);
      await records.link(later, template.id, SYSTEM_ORIGIN);
      expect((await shown(later)).ids).toEqual([template.id]);
    });

    it.each([false, true])(
      "loses a deleted template at once, and its answers in turns (archived: %s)",
      async (isArchived) => {
        const template = await newTemplate({}, [{}, {}]);
        const other = await newTemplate();
        const all: RecordRef[] = [];
        for (let i = 0; i < 3; i++) {
          const record = await newRecord(kind);
          await records.link(record, template.id, SYSTEM_ORIGIN);
          await records.saveValues(
            record,
            template.fields.map(({ id }) => ({ fieldId: id, value: "x" })),
            SYSTEM_ORIGIN,
          );
          await records.link(record, other.id, SYSTEM_ORIGIN);
          await answer(record, other, "fica");
          all.push(record);
        }
        await records.unlink(all[2]!, template.id, SYSTEM_ORIGIN);
        expect(await templates.usage(accountId, template.id)).toMatchObject({
          [`${kind}Count`]: 2,
          unlinkedCount: 1,
        });
        await templates.setArchived(accountId, template.id, isArchived);
        const turn = () => templates.erasureTurn(accountId, template.id, 4);
        // Only of a deleted one.
        expect(await turn()).toEqual({ erased: 0, isPending: false });
        expect(await templates.delete(accountId, template.id)).toBe(true);
        for (const record of all)
          expect((await shown(record)).ids).toEqual([other.id]);
        const deleted = { accountId, id: template.id };
        expect(await templates.erasuresInternal()).toContainEqual(deleted);
        // Four of the six answers and the three links; then the last two.
        expect(await turn()).toEqual({ erased: 7, isPending: true });
        expect(await turn()).toEqual({ erased: 2, isPending: false });
        expect(await turn()).toEqual({ erased: 0, isPending: false });
        expect(await templates.erasuresInternal()).not.toContainEqual(deleted);
        expect(
          await prisma.custom_field_template.count({
            where: { id: template.id },
          }),
        ).toBe(0);
        for (const record of all)
          expect(await shown(record)).toEqual({
            ids: [other.id],
            values: ["fica"],
          });
      },
    );

    it("leaves what somebody is writing for the next turn of an erasure", async () => {
      const template = await newTemplate();
      const record = await newRecord(kind);
      await records.link(record, template.id, SYSTEM_ORIGIN);
      await templates.delete(accountId, template.id);
      const turn = () => templates.erasureTurn(accountId, template.id, 9);
      await prisma.$transaction(async (tx) => {
        await customFieldTables(tx, record).setLink(template.id, {
          created_at: new Date(),
        });
        expect(await turn()).toEqual({ erased: 0, isPending: true });
      });
      expect(await turn()).toEqual({ erased: 1, isPending: false });
    });

    it("counts no archived template in the limit of the account", async () => {
      const archived = await newTemplate();
      const live = await prisma.custom_field_template.count({
        where: { account_id: accountId, deleted_at: null, archived_at: null },
      });
      const length = MAX_CUSTOM_TEMPLATES_PER_ACCOUNT - live;
      const fill = Array.from({ length }, () => ({
        id: randomUUID(),
        account_id: accountId,
        name: randomUUID(),
      }));
      await prisma.custom_field_template.createMany({ data: fill });
      const limit = { code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_LIMIT };
      await expect(newTemplate()).rejects.toMatchObject(limit);
      await templates.setArchived(accountId, archived.id, true);
      const last = await newTemplate();
      await expect(
        templates.setArchived(accountId, archived.id, false),
      ).rejects.toMatchObject(limit);
      await prisma.custom_field_template.deleteMany({
        where: { id: { in: [last.id, ...fill.map(({ id }) => id)] } },
      });
    });

    it("is born with exactly the templates picked, in their order, or not at all", async () => {
      await newTemplate(applies, [{ defaultValue: "x" }]);
      const [first, second] = [await newTemplate(), await newTemplate()];
      const values: CustomValue[] = [
        { fieldId: first.fields[0]!.id, value: "oi" },
      ];
      const record = await newRecord(kind);
      const replace = (templateIds: string[]) =>
        inTransaction((tx) =>
          replaceCustomFields(tx, record, { templateIds, values }),
        );
      await replace([second.id, first.id]);
      const wanted = { ids: [second.id, first.id], values: ["oi"] };
      expect(await shown(record)).toEqual(wanted);

      await templates.setArchived(accountId, second.id, true);
      await expect(replace([second.id, first.id])).rejects.toMatchObject({
        code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_CHANGED,
      });
      await templates.setArchived(accountId, second.id, false);
      expect(await shown(record)).toEqual(wanted);
    });

    it("is out of reach of another account", async () => {
      const record = await newRecord(kind);
      const template = await newTemplate();
      const foreign = { ...record, accountId: otherAccountId };
      expect(await records.find(foreign)).toBeNull();
      expect(await records.link(foreign, template.id, SYSTEM_ORIGIN)).toBe(
        false,
      );
      expect(await records.unlink(foreign, template.id, SYSTEM_ORIGIN)).toBe(
        false,
      );
      expect(await records.saveValues(foreign, [], SYSTEM_ORIGIN)).toBe(false);
      const theirs = await newTemplate({}, [{}], otherAccountId);
      await expect(
        records.link(record, theirs.id, SYSTEM_ORIGIN),
      ).rejects.toMatchObject({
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
      await records.link(contact, template.id, SYSTEM_ORIGIN);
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
      await records.link(from, both.id, SYSTEM_ORIGIN);
      await records.link(from, only.id, SYSTEM_ORIGIN);
      await records.link(into, both.id, SYSTEM_ORIGIN);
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

    it("keeps its own version, and a field taken out comes back answered", async () => {
      const template = await newTemplate({}, [{ label: "A" }, { label: "B" }]);
      const [a, b] = template.fields;
      const [from, into] = [await newContact(), await newContact()];
      await records.link(into, template.id, SYSTEM_ORIGIN);
      await records.hideField(into, template.id, a!.id, SYSTEM_ORIGIN);
      await records.hideField(into, template.id, b!.id, SYSTEM_ORIGIN);
      const saved = await save(template, [
        keep(a!),
        keep(b!),
        draft({ label: "C" }),
      ]);
      await records.link(from, template.id, SYSTEM_ORIGIN);
      const c = saved!.fields[2]!;
      await records.saveValues(
        from,
        [
          { fieldId: a!.id, value: "dele" },
          { fieldId: c.id, value: "novo" },
        ],
        SYSTEM_ORIGIN,
      );
      await prisma.$executeRaw`SELECT merge_contacts(${from.id}, ${into.id}, NULL)`;
      const { values, templates: linked } = (await records.find(into))!;
      expect(linked[0]).toMatchObject({
        isOutdated: true,
        fields: [
          { id: a!.id, isArchived: false },
          { id: c.id, isArchived: true },
        ],
      });
      expect(Object.fromEntries(values)).toEqual({
        [a!.id]: "dele",
        [c.id]: "novo",
      });
    });

    it("prefers a typed answer to an untouched default or a hidden one", async () => {
      const auto = await newTemplate({}, [{ defaultValue: "não" }]);
      const hidden = await newTemplate();
      const [from, into] = [await newContact(), await newContact()];
      for (const contact of [from, into])
        for (const template of [auto, hidden])
          await records.link(contact, template.id, SYSTEM_ORIGIN);
      await answer(from, auto, "sim");
      await answer(from, hidden, "à vista");
      await answer(into, hidden, "escondido");
      await records.unlink(into, hidden.id, SYSTEM_ORIGIN);
      await prisma.$executeRaw`SELECT merge_contacts(${from.id}, ${into.id}, NULL)`;
      const { values } = (await records.find(into))!;
      expect(values.get(auto.fields[0]!.id)).toBe("sim");
      expect(values.get(hidden.fields[0]!.id)).toBe("à vista");
    });
  });

  it.each(["contact", "deal"] as const)(
    "logs on a %s which template and which fields changed, never the answers",
    async (kind) => {
      const record = await newRecord(kind);
      const template = await newTemplate({ name: "Imóvel" }, [
        { label: "Quartos" },
        { label: "Bairro" },
      ]);
      const [rooms, area] = template.fields;
      const origin = { ...userOrigin("u-1"), batchId: "batch" };
      const save_ = (...values: (string | null)[]) =>
        records.saveValues(
          record,
          values.map((value, index) => ({
            fieldId: [rooms, area][index]!.id,
            value,
          })),
          origin,
        );
      await records.link(record, template.id, origin);
      await records.link(record, template.id, origin);
      await save_("3", null);
      await save_("3", "Centro");
      await records.upgrade(record, template.id, origin);
      const saved = await save(template, [
        keep(rooms!, { label: "Dormitórios" }),
        keep(area!),
      ]);
      await records.upgrade(record, saved!.id, origin);
      await records.hideField(record, template.id, area!.id, origin);
      await records.hideField(record, template.id, area!.id, origin);
      await records.unlink(record, template.id, origin);
      await records.unlink(record, template.id, origin);

      const about = { id: template.id, name: "Imóvel" };
      const lines = await prisma.account_event.findMany({
        where: { account_id: accountId },
        orderBy: { created_at: "asc" },
      });
      expect(lines.map(({ payload }) => payload)).toEqual([
        { template: { ...about, change: "linked" } },
        { customFields: [{ id: rooms!.id, label: "Quartos" }] },
        { customFields: [{ id: area!.id, label: "Bairro" }] },
        { template: { ...about, change: "upgraded" } },
        {
          customFields: [{ id: area!.id, label: "Bairro" }],
          template: { ...about, change: "field_removed" },
        },
        { template: { ...about, change: "unlinked" } },
      ]);
      for (const line of lines)
        expect(line).toMatchObject({
          type: `${kind}.updated`,
          contact_id: expect.any(String),
          deal_id: kind === "deal" ? record.id : null,
          actor_user_id: "u-1",
          batch_id: "batch",
        });
    },
  );
});
