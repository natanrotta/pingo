import { InMemoryContactsRepository } from "@modules/contacts/test/in-memory-contacts.repository";
import { InMemoryTagsRepository } from "@modules/contacts/test/in-memory-tags.repository";
import type { CustomFieldValue } from "@pingo/shared-types";
import type { RecordKind } from "@modules/custom-fields/domain/value-object/record-kind";
import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { InMemoryRecordCustomFieldsRepository } from "@modules/custom-fields/test/in-memory-record-custom-fields.repository";
import { PipelineWebhookCustomFields } from "@modules/pipeline/application/service/pipeline-webhook-custom-fields";
import { InMemoryDealsRepository } from "./in-memory-deals.repository";
import { InMemoryPipelineGroupsRepository } from "./in-memory-pipeline-groups.repository";
import { InMemoryPipelineStagesRepository } from "./in-memory-pipeline-stages.repository";
import { InMemoryPipelinesRepository } from "./in-memory-pipelines.repository";
import { InMemoryPipelineWebhooksRepository } from "./in-memory-pipeline-webhooks.repository";

/** The four in-memory repositories, wired to each other like the database:
 *  a deleted group's origins move, a deleted origin takes its stages and
 *  deals, a deleted stage's deals go to Base. */
export function pipelineWorld() {
  const groups = new InMemoryPipelineGroupsRepository();
  const stages = new InMemoryPipelineStagesRepository();
  const deals = new InMemoryDealsRepository();
  const pipelines = new InMemoryPipelinesRepository(stages, deals);
  groups.pipelines = pipelines;
  stages.deals = deals;
  deals.stages = stages;
  deals.pipelines = pipelines;
  deals.groups = groups;
  return { groups, stages, deals, pipelines };
}

/** A world with one origin of account "a" (Base and Concluído only) and its
 *  contact "c1". */
export async function boardWorld() {
  const world = pipelineWorld();
  const group = await world.groups.ensureDefault("a");
  const created = await world.pipelines.create("a", {
    groupId: group.id,
    name: "Inbound",
  });
  const [base, done] = created.stages;
  if (!base || !done) throw new Error("An origin without Base or Concluído");
  world.deals.addContact({ id: "c1", name: "Ana" });
  return { ...world, pipelineId: created.pipeline.id, base, done };
}

/** `boardWorld` with a stage "Qualificação" between Base and Concluído, the
 *  account's tags and contacts, and its webhooks. A contact made in
 *  `contacts` can be given a deal (`deals` knows it too). A contact and a deal
 *  start with the custom templates that apply by themselves, like the
 *  database's triggers do. */
export async function webhookWorld() {
  const world = await boardWorld();
  const saved = await world.stages.save("a", world.pipelineId, [
    { name: "Qualificação", color: "blue" },
  ]);
  const qualify = saved?.find(({ kind }) => kind === "CUSTOM");
  if (!qualify) throw new Error("The stage was not saved");
  const tags = new InMemoryTagsRepository();
  const contacts = new InMemoryContactsRepository(tags);
  const customTemplates = new InMemoryCustomFieldTemplatesRepository();
  const records = new InMemoryRecordCustomFieldsRepository(customTemplates);
  const addRecord = async (kind: RecordKind, accountId: string, id: string) => {
    const applied = (await customTemplates.list(accountId)).filter(
      (template) => {
        const { appliesToContacts, appliesToDeals, isArchived } =
          template.toJSON();
        return (
          !isArchived &&
          (kind === "contact" ? appliesToContacts : appliesToDeals)
        );
      },
    );
    records.addRecord(
      { kind, accountId, id },
      applied.map((template) => template.id),
      Object.fromEntries(
        applied
          .flatMap((template) => template.fields)
          .filter(({ defaultValue }) => defaultValue !== null)
          .map((field) => [field.id, field.defaultValue as CustomFieldValue]),
      ),
    );
  };
  const createDeal = world.deals.create.bind(world.deals);
  world.deals.create = async (accountId, ...rest) => {
    const card = await createDeal(accountId, ...rest);
    if (card) await addRecord("deal", accountId, card.id);
    return card;
  };
  const create = contacts.create.bind(contacts);
  contacts.create = async (data) => {
    const contact = await create(data);
    world.deals.addContact({
      id: contact.id,
      accountId: data.accountId,
      name: contact.name,
    });
    await addRecord("contact", data.accountId, contact.id);
    return contact;
  };
  const webhooks = new InMemoryPipelineWebhooksRepository(world.pipelines);
  return {
    ...world,
    qualify,
    tags,
    contacts,
    webhooks,
    customTemplates,
    records,
    customFields: new PipelineWebhookCustomFields(customTemplates, records),
  };
}
