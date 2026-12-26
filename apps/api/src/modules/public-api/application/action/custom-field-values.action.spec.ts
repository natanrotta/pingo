import { randomUUID } from "node:crypto";
import type { CustomFieldType } from "@pingo/shared-types";
import { CreateCustomFieldTemplateUseCase } from "@modules/custom-fields/application/use-case/templates";
import {
  type CrmWorld,
  crmWorld,
  dataOf,
} from "@modules/public-api/test/crm-actions-harness";
import { ErrorCodes } from "@shared/error/error-codes";
import { MCP_TOOLS } from "../service/mcp-catalog";

const instances = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("tsyringe", async (original) => ({
  ...((await original()) as object),
  container: { resolve: (key: unknown) => instances.get(key) },
}));

interface Answers {
  customFields: { fieldId: string; label: string; value: unknown }[];
}

const field = (
  label: string,
  type: CustomFieldType,
  options: string[] = [],
) => ({
  label,
  type,
  options: options.map((option) => ({ id: randomUUID(), label: option })),
  isRequired: false,
  defaultValue: null,
});

describe.each(["contact", "deal"] as const)("custom fields of a %s", (kind) => {
  let world: CrmWorld;
  let id: string;
  const call = async <T>(name: string, args: object) =>
    dataOf<T>(await world.call(MCP_TOOLS, name, args));
  const read = async () =>
    (await call<Answers>(`${kind}s_get`, { [`${kind}Id`]: id })).customFields;
  const fieldId = async (label: string) =>
    (await read()).find((field) => field.label === label)!.fieldId;
  const set = async (values: Record<string, unknown>) =>
    call<Answers>(`${kind}s_set_fields`, {
      [`${kind}Id`]: id,
      fields: await Promise.all(
        Object.entries(values).map(async ([label, value]) => ({
          fieldId: await fieldId(label),
          value,
        })),
      ),
    });
  const answers = async () =>
    Object.fromEntries(
      (await read()).map(({ label, value }) => [label, value]),
    );

  beforeEach(async () => {
    world = await crmWorld(instances);
    const contact = await world.seedContact("Ana");
    id = contact.id;
    if (kind === "deal") {
      const deal = await world.deals.create(world.access.accountId, {
        contactId: contact.id,
        pipelineId: world.pipelineId,
        stageId: world.base.id,
        tagIds: [],
        assignee: { type: "agent", agentId: world.agent.id },
      });
      id = deal!.id;
    }
    const template = await new CreateCustomFieldTemplateUseCase(
      world.templates,
    ).execute({
      accountId: world.access.accountId,
      name: "Cadastro",
      description: null,
      appliesToContacts: false,
      appliesToDeals: false,
      fields: [
        field("Plano", "OPTION", ["Base", "Pro"]),
        field("Canais", "MULTI_OPTION", ["E-mail", "Chat"]),
        field("Orçamento", "MONETARY"),
      ],
    });
    world.records.addRecord({ kind, accountId: world.access.accountId, id }, [
      template.id,
    ]);
  });

  it("are read with their options by label, and written the same way", async () => {
    expect(await read()).toEqual([
      expect.objectContaining({
        template: "Cadastro",
        label: "Plano",
        type: "OPTION",
        options: ["Base", "Pro"],
        value: null,
      }),
      expect.objectContaining({ label: "Canais", options: ["E-mail", "Chat"] }),
      expect.not.objectContaining({ options: expect.anything() }),
    ]);

    const saved = await set({
      Plano: "Pro",
      Canais: ["Chat"],
      Orçamento: 150000,
    });
    expect(saved.customFields).toEqual(await read());
    expect(await answers()).toEqual({
      Plano: "Pro",
      Canais: ["Chat"],
      Orçamento: 150000,
    });
    expect(world.lastAction()).toMatchObject({
      kind: `fill_${kind}_fields`,
      mode: "direct",
      status: "executed",
      targetLabel: "Ana",
    });
    const body = JSON.stringify(world.lastAction()?.body);
    expect(body).toContain("Vazio → Pro");
    expect(body).toContain("Vazio → 1500.00");

    await set({ Plano: null });
    expect(await answers()).toMatchObject({ Plano: null, Canais: ["Chat"] });
  });

  it("keeps an option archived since, and writes back what it read whole", async () => {
    const long = "x".repeat(4500);
    const template = world.templates.seed({
      name: "Antigo",
      fields: [
        {
          id: randomUUID(),
          label: "Região",
          type: "MULTI_OPTION",
          options: [
            { id: "o-1", label: "Sul", isArchived: true },
            { id: "o-2", label: "Norte", isArchived: false },
          ],
        },
        { id: randomUUID(), label: "Resumo", type: "RICH_TEXT" },
      ],
    });
    const [region, about] = template.fields;
    world.records.addRecord(
      { kind, accountId: world.access.accountId, id },
      [template.id],
      { [region!.id]: ["o-1"], [about!.id]: long },
    );

    expect(await answers()).toEqual({ Região: ["Sul"], Resumo: long });
    const saved = await set({ Região: ["Sul", "Norte"], Resumo: `${long}!` });
    expect(saved.customFields.map(({ value }) => value)).toEqual([
      ["Sul", "Norte"],
      `${long}!`,
    ]);
    // Taken out, it cannot be picked again.
    await set({ Região: ["Norte"] });
    await expect(set({ Região: ["Sul"] })).rejects.toMatchObject({
      code: ErrorCodes.CUSTOM_FIELD_VALUE_INVALID,
    });
  });

  it("an answer that does not fit is refused before anybody is asked", async () => {
    world.policy({ [`fill_${kind}_fields`]: "approval" });
    for (const wrong of [{ Plano: "Max" }, { Orçamento: "muito" }]) {
      await expect(set(wrong)).rejects.toMatchObject({
        code: ErrorCodes.CUSTOM_FIELD_VALUE_INVALID,
      });
    }
    await expect(
      call(`${kind}s_set_fields`, {
        [`${kind}Id`]: id,
        fields: [
          { fieldId: "0b0f1c1e-6f0a-4c55-9d3e-3f1a1e6f7a11", value: "x" },
        ],
      }),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(world.ai.actions.rows).toHaveLength(0);
  });

  it("refuses the same field twice, and arguments of the other kind", async () => {
    const plan = { fieldId: await fieldId("Plano"), value: "Pro" };
    await expect(
      call(`${kind}s_set_fields`, {
        [`${kind}Id`]: id,
        fields: [plan, plan],
      }),
    ).rejects.toMatchObject({ name: "ZodError" });
    const other = kind === "contact" ? "dealId" : "contactId";
    await expect(
      call(`${kind}s_set_fields`, { [other]: id, fields: [plan] }),
    ).rejects.toMatchObject({ name: "ZodError" });
  });
});
