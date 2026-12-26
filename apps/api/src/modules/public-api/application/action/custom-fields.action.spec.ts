import { randomUUID } from "node:crypto";
import type {
  CustomFieldTemplateDetailDTO,
  BulkOperationDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { BulkTemplateUseCase } from "@modules/custom-fields/application/use-case/records/bulk-template.use-case";
import {
  CreateCustomFieldTemplateUseCase,
  GetCustomFieldTemplateUseCase,
  ListCustomFieldTemplatesUseCase,
} from "@modules/custom-fields/application/use-case/templates";
import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { InMemoryRecordCustomFieldsRepository } from "@modules/custom-fields/test/in-memory-record-custom-fields.repository";
import { crmWorld, dataOf } from "@modules/public-api/test/crm-actions-harness";
import { ForbiddenError } from "@shared/error";
import { MCP_TOOLS } from "../service/mcp-catalog";
import { allowsTool } from "../service/tool-features";
import { AGENT_ACTIONS } from "./index";

const instances = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("tsyringe", async (original) => ({
  ...((await original()) as object),
  container: { resolve: (key: unknown) => instances.get(key) },
}));

const draft = {
  name: "Cadastro",
  fields: [
    {
      label: "Plano",
      type: "OPTION",
      options: ["Base", "Pro"],
      defaultValue: "Pro",
    },
  ],
};
async function setup() {
  const world = await crmWorld(instances);
  const templates = new InMemoryCustomFieldTemplatesRepository();
  const records = new InMemoryRecordCustomFieldsRepository(templates);
  const requireDeal = vi.fn().mockResolvedValue(undefined);
  instances
    .set(
      CreateCustomFieldTemplateUseCase,
      new CreateCustomFieldTemplateUseCase(templates),
    )
    .set(
      GetCustomFieldTemplateUseCase,
      new GetCustomFieldTemplateUseCase(templates),
    )
    .set(
      ListCustomFieldTemplatesUseCase,
      new ListCustomFieldTemplatesUseCase(templates),
    )
    .set(BulkTemplateUseCase, new BulkTemplateUseCase(records))
    .set(DI_TOKENS.AgentWorkGateway, { requireDeal });
  const call = async <T>(name: string, args: unknown) =>
    dataOf<T>(await world.call(MCP_TOOLS, name, args));
  const create = () =>
    call<CustomFieldTemplateDetailDTO>("custom_field_templates_create", draft);
  return { world, records, templates, call, create, requireDeal };
}

describe("custom field MCP tools", () => {
  it("restricts writes and separates contact access from pipeline access", () => {
    const keys = ["PUBLIC_API", "MCP", "CONTACTS"];
    expect(allowsTool(keys, "custom_field_templates_list", true)).toBe(true);
    expect(allowsTool(keys, "custom_field_templates_create", false)).toBe(
      false,
    );
    keys.push("AI_ACTIONS");
    expect(allowsTool(keys, "contacts_link_template", false)).toBe(true);
    expect(allowsTool(keys, "deals_link_template", false)).toBe(false);
  });
  it("creates after approval, preserving the option default, and lists it", async () => {
    const { world, call, templates } = await setup();
    const pending = await call<{ actionId: string }>(
      "custom_field_templates_create",
      draft,
    );
    expect(templates.rows.size).toBe(0);
    const model = (await world.approve(
      AGENT_ACTIONS,
      pending.actionId,
    )) as CustomFieldTemplateDetailDTO;
    expect(model.fields[0]?.defaultValue).toEqual(
      model.fields[0]?.options[1]?.id,
    );
    expect(await call("custom_field_templates_list", {})).toEqual([
      { name: draft.name, id: model.id, fields: ["Plano"] },
    ]);
  });
  it("links once per contact, rejects unknown targets and limits batch size", async () => {
    const { world, call, create, records } = await setup();
    world.policy({
      create_field_template: "direct",
      link_contact_template: "direct",
    });
    const model = await create();
    const ids = await Promise.all(
      ["Ana", "Bia"].map(async (name) => (await world.seedContact(name)).id),
    );
    const refs = ids.map((id) => ({
      id,
      accountId: world.access.accountId,
      kind: "contact" as const,
    }));
    for (const ref of refs) records.addRecord(ref);
    const link = (ids: string[]) =>
      call<BulkOperationDTO>("contacts_link_template", {
        ids,
        templateId: model.id,
      });
    await expect(link([...ids, randomUUID()])).rejects.toMatchObject({
      statusCode: 404,
    });
    await expect(link(Array(101).fill(ids[0]))).rejects.toMatchObject({
      name: "ZodError",
    });
    expect(await link([...ids, ...ids])).toMatchObject({
      status: "queued",
      total: 2,
    });
    expect(world.pending[0]).toMatchObject({
      type: "template",
      ids,
      kind: "contact",
    });
    await new BulkTemplateUseCase(records).execute({
      kind: "contact",
      ids,
      accountId: world.access.accountId,
      action: "link",
      templateId: model.id,
      origin: SYSTEM_ORIGIN,
    });
    for (const ref of refs)
      expect((await records.find(ref))?.templates[0]?.id).toBe(model.id);
  });
  it("checks ownership for every deal and reports each refusal", async () => {
    const { world, call, records, create, requireDeal } = await setup();
    world.policy({
      create_field_template: "direct",
      link_deal_template: "direct",
    });
    const model = await create();
    const refs = [];
    for (const name of ["Ana", "Bia"]) {
      const { id } = await world.seedContact(name);
      const deal = await world.deals.create(world.access.accountId, {
        contactId: id,
        pipelineId: world.pipelineId,
        stageId: world.base.id,
        tagIds: [],
      });
      const ref = {
        id: deal!.id,
        accountId: world.access.accountId,
        kind: "deal" as const,
      };
      records.addRecord(ref);
      refs.push(ref);
    }
    requireDeal.mockRejectedValueOnce(new ForbiddenError());
    const queued = await call<BulkOperationDTO>("deals_link_template", {
      ids: refs.map((r) => r.id),
      templateId: model.id,
    });
    expect(queued).toMatchObject({ status: "queued", total: 2 });
    expect(requireDeal).not.toHaveBeenCalled();
    expect(world.pending[0]).toMatchObject({
      type: "template",
      kind: "deal",
      ids: refs.map((r) => r.id),
    });
    const result = await new BulkTemplateUseCase(records).execute({
      kind: "deal",
      ids: refs.map((r) => r.id),
      accountId: world.access.accountId,
      action: "link",
      templateId: model.id,
      origin: SYSTEM_ORIGIN,
      beforeEach: requireDeal,
    });
    expect(result.succeeded).toBe(1);
    expect(result.failed[0]?.id).toBe(refs[0]!.id);
    expect(requireDeal).toHaveBeenCalledTimes(2);
    expect((await records.find(refs[0]!))?.templates).toHaveLength(0);
    expect((await records.find(refs[1]!))?.templates).toHaveLength(1);
  });
});
