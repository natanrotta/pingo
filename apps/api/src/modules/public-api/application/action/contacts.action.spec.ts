import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { readFileSync } from "node:fs";
import path from "node:path";
import { AI_ACTION_KINDS } from "@pingo/shared-types";
import {
  type CrmWorld,
  crmWorld,
  dataOf,
} from "@modules/public-api/test/crm-actions-harness";
import { ErrorCodes } from "@shared/error/error-codes";
import { toTool } from "./agent-action";
import { CONTACTS_ACTIONS } from "./contacts.action";

const instances = vi.hoisted(() => new Map<unknown, unknown>());

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (key: unknown) => instances.get(key) },
}));

describe("CONTACTS_ACTIONS", () => {
  let world: CrmWorld;
  const call = (name: string, args: unknown) =>
    world.call(CONTACTS_ACTIONS, name, args);

  beforeEach(async () => {
    world = await crmWorld(instances);
  });

  it("are the tools the catalog names for the contacts", () => {
    const expected = AI_ACTION_KINDS.filter(
      ({ group }) => group === "contacts",
    ).flatMap(({ tools }) => [...tools]);
    expect(CONTACTS_ACTIONS.map(({ name }) => name).sort()).toEqual(
      expected.sort(),
    );
  });

  it("have every text in the three languages, with the same keys", () => {
    const keysOf = (value: unknown, prefix = ""): string[] =>
      value && typeof value === "object"
        ? Object.entries(value).flatMap(([key, item]) =>
            keysOf(item, `${prefix}${key}.`),
          )
        : [prefix];
    const read = (language: string) => {
      const file = path.join(
        __dirname,
        `../../../../shared/i18n/locales/${language}/actions.json`,
      );
      const all = JSON.parse(readFileSync(file, "utf8")) as {
        contacts: unknown;
        deals: unknown;
      };
      return keysOf({ contacts: all.contacts, deals: all.deals }).sort();
    };
    expect(read("pt-BR").length).toBeGreaterThan(40);
    expect(read("en")).toEqual(read("pt-BR"));
    expect(read("es")).toEqual(read("pt-BR"));
  });

  it("never shows a key in place of a text", async () => {
    const ana = await world.seedContact("Ana");
    const vip = world.tags.seed({ label: "VIP" });
    world.policy(
      Object.fromEntries(
        AI_ACTION_KINDS.map(({ key }) => [key, "approval" as const]),
      ),
    );
    const calls: [string, unknown][] = [
      ["contacts_create", { name: "Bia", email: "bia@x.com" }],
      ["contacts_update", { contactId: ana.id, name: "Ana Souza" }],
      ["contacts_import", { contacts: [{ email: "c@x.com" }] }],
      ["contacts_tag", { contactIds: [ana.id], tagId: vip.id }],
      ["contacts_untag", { contactIds: [ana.id], tagId: vip.id }],
      ["tags_create", { label: "Novo", color: "blue" }],
      ["tags_update", { tagId: vip.id, label: "Top" }],
      ["tags_delete", { tagId: vip.id }],
      ["contacts_delete", { contactIds: [ana.id] }],
    ];
    for (const [name, args] of calls) await call(name, args);
    expect(world.ai.actions.rows).toHaveLength(calls.length);
    const written = JSON.stringify(
      world.ai.actions.rows.map(({ title, summary, body }) => ({
        title,
        summary,
        body,
      })),
    );
    expect(written).not.toMatch(/contacts\.|deals\./);
    // Nothing ran: every one waits for the user.
    expect(world.contacts.rows.size).toBe(1);
  });

  it("creates a contact directly and records it", async () => {
    const vip = world.tags.seed({ label: "VIP" });
    const created = dataOf<{ id: string }>(
      await call("contacts_create", {
        name: "Bia",
        email: "BIA@x.com",
        tagIds: [vip.id],
        reason: "Pediu contato",
      }),
    );
    expect(world.contacts.rows.get(created.id)).toMatchObject({
      name: "Bia",
      email: "bia@x.com",
    });
    expect(world.lastAction()).toMatchObject({
      kind: "create_contact",
      status: "executed",
      mode: "direct",
      title: "Criar contato",
      summary: "Bia",
      targetType: "contact",
      targetLabel: "Bia",
      reason: "Pediu contato",
      body: {
        version: 1,
        blocks: [
          {
            type: "fields",
            items: [
              { label: "Nome", value: "Bia" },
              { label: "E-mail", value: "bia@x.com" },
              { label: "Tags", value: "VIP" },
            ],
          },
        ],
      },
    });
  });

  it("refuses a tag that is not the account's before anything is recorded", async () => {
    await expect(
      call("contacts_create", {
        name: "Bia",
        email: "bia@x.com",
        tagIds: ["7c1a1f0e-9d0b-4a53-8f39-3f0f1c1d2e3f"],
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.TAG_NOT_FOUND });
    expect(world.ai.actions.rows).toHaveLength(0);
  });

  it("edits a contact, showing what changes", async () => {
    const ana = await world.seedContact("Ana", "ana@x.com");
    await call("contacts_update", {
      contactId: ana.id,
      name: "Ana Souza",
      email: null,
      phone: { number: "48991023381", country: "BR" },
    });
    expect(world.contacts.rows.get(ana.id)).toMatchObject({
      name: "Ana Souza",
      email: null,
    });
    expect(world.lastAction()).toMatchObject({
      kind: "edit_contact",
      status: "executed",
      contactId: ana.id,
      targetLabel: "Ana",
      body: {
        blocks: [
          {
            items: [
              { label: "Nome", value: "Ana → Ana Souza" },
              { label: "E-mail", value: "ana@x.com → (vazio)" },
              { label: "Telefone", value: "(vazio) → 48991023381" },
            ],
          },
        ],
      },
    });
    await expect(
      call("contacts_update", { contactId: ana.id }),
    ).rejects.toMatchObject({ name: "ZodError" });
  });

  it("holds an import for the user, and runs it when approved", async () => {
    const list = {
      contacts: [
        { name: "Ana", email: "ana@x.com", tags: ["Lead"] },
        { phone: "48991023381" },
      ],
    };
    const answer = dataOf<{ status: string; actionId: string }>(
      await call("contacts_import", list),
    );
    expect(answer.status).toBe("pending_approval");
    expect(world.contacts.rows.size).toBe(0);
    expect(world.lastAction()).toMatchObject({
      kind: "import_contacts",
      status: "pending",
      mode: "approval",
      summary: "2 contatos",
      body: {
        blocks: [
          {
            items: [
              { label: "Linhas", value: "2" },
              { label: "Tags", value: "Lead" },
            ],
          },
          { type: "list", items: ["Ana", "48991023381"] },
        ],
      },
    });

    expect(world.pending).toHaveLength(0);
    expect(
      await world.approve(CONTACTS_ACTIONS, answer.actionId),
    ).toMatchObject({ status: "queued", total: 2 });
    expect(world.pending[0]).toMatchObject({ type: "importContacts" });
    expect(world.contacts.rows.size).toBe(0);
  });

  it("tags and untags directly, counting the contacts it reaches", async () => {
    const ana = await world.seedContact("Ana");
    const bia = await world.seedContact("Bia");
    const vip = world.tags.seed({ label: "VIP" });
    const args = {
      contactIds: [ana.id, bia.id, "7c1a1f0e-9d0b-4a53-8f39-3f0f1c1d2e3f"],
      tagId: vip.id,
    };

    expect(dataOf(await call("contacts_tag", args))).toMatchObject({
      status: "queued",
      action: "tag",
      total: 3,
    });
    expect(world.pending[0]).toMatchObject({
      type: "contacts",
      input: { ...args, action: "addTag" },
    });
    expect(world.lastAction()).toMatchObject({
      kind: "apply_tag",
      status: "executed",
      title: "Aplicar tag",
      summary: "Tag VIP em 2 contatos",
      targetType: "tag",
      targetLabel: "VIP",
      body: { blocks: [{ type: "fields" }, { items: ["Ana", "Bia"] }] },
    });

    await call("contacts_untag", { contactIds: [ana.id], tagId: vip.id });
    expect(world.pending[1]).toMatchObject({
      type: "contacts",
      input: { action: "removeTag" },
    });
    expect(world.contacts.rows.get(ana.id)?.tagIds).toEqual([]);
    expect(world.lastAction()).toMatchObject({
      kind: "apply_tag",
      title: "Tirar tag",
      summary: "Tag VIP de 1 contato",
      contactId: ana.id,
    });

    await expect(
      call("contacts_tag", {
        contactIds: ["7c1a1f0e-9d0b-4a53-8f39-3f0f1c1d2e3f"],
        tagId: vip.id,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTACT_NOT_FOUND });
  });

  it("asks first when a direct action reaches more than 50 contacts", async () => {
    const vip = world.tags.seed({ label: "VIP" });
    const many = [];
    for (let index = 0; index < 51; index += 1) {
      many.push((await world.seedContact(`Contato ${index}`)).id);
    }
    const answer = dataOf<{ status: string; actionId: string }>(
      await call("contacts_tag", { contactIds: many, tagId: vip.id }),
    );
    expect(answer.status).toBe("pending_approval");
    expect(world.contacts.rows.get(many[0]!)?.tagIds).toEqual([]);
    const row = world.lastAction();
    expect(row).toMatchObject({ status: "pending", kind: "apply_tag" });
    // Ten names and how many are left.
    expect(row?.body?.blocks[1]).toMatchObject({
      type: "list",
      items: expect.arrayContaining(["e mais 41"]),
    });

    expect(
      await world.approve(CONTACTS_ACTIONS, answer.actionId),
    ).toMatchObject({
      status: "queued",
      total: 51,
    });
  });

  it("refuses and records what the policy blocks", async () => {
    world.policy({ manage_tags: "blocked" });
    await expect(
      call("tags_create", { label: "Novo", color: "blue" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AGENT_ACTION_BLOCKED });
    expect(world.tags.rows.size).toBe(0);
    expect(world.lastAction()).toMatchObject({
      kind: "manage_tags",
      status: "blocked",
      title: "Criar tag",
    });
  });

  it("creates, renames and deletes a tag once the user approves", async () => {
    const ask = async (name: string, args: unknown) => {
      const { actionId } = dataOf<{ actionId: string }>(await call(name, args));
      return world.approve(CONTACTS_ACTIONS, actionId);
    };
    const created = (await ask("tags_create", {
      label: "Novo",
      color: "blue",
    })) as { id: string };
    expect(world.tags.rows.get(created.id)?.label).toBe("Novo");

    await ask("tags_update", { tagId: created.id, label: "Quente" });
    expect(world.tags.rows.get(created.id)?.label).toBe("Quente");
    expect(world.lastAction()).toMatchObject({
      kind: "manage_tags",
      summary: "Novo → Quente",
      targetLabel: "Novo",
    });

    const ana = await world.seedContact("Ana");
    await world.contacts.bulkTag(
      "a",
      [ana.id],
      "addTag",
      created.id,
      SYSTEM_ORIGIN,
    );
    const pending = dataOf<{ actionId: string }>(
      await call("tags_delete", { tagId: created.id }),
    );
    expect(world.lastAction()).toMatchObject({
      title: "Excluir tag",
      summary: "Quente, usada em 1 contato",
    });
    expect(await world.approve(CONTACTS_ACTIONS, pending.actionId)).toEqual({
      deleted: true,
    });
    expect(world.tags.rows.size).toBe(0);

    // Gone meanwhile: the approval of another delete fails.
    await expect(
      world.approve(CONTACTS_ACTIONS, pending.actionId),
    ).rejects.toMatchObject({ code: ErrorCodes.TAG_NOT_FOUND });
  });

  it("deletes contacts only after the user says yes", async () => {
    const ana = await world.seedContact("Ana");
    const bia = await world.seedContact("Bia");
    const answer = dataOf<{ status: string; actionId: string }>(
      await call("contacts_delete", { contactIds: [ana.id, bia.id] }),
    );
    expect(answer.status).toBe("pending_approval");
    expect(world.contacts.rows.get(ana.id)?.deletedAt).toBeNull();
    expect(world.lastAction()).toMatchObject({
      kind: "delete_contacts",
      status: "pending",
      summary: "2 contatos",
      body: {
        blocks: [
          { type: "fields" },
          { type: "list", items: ["Ana", "Bia"] },
          { type: "text" },
        ],
      },
    });

    expect(
      await world.approve(CONTACTS_ACTIONS, answer.actionId),
    ).toMatchObject({
      status: "queued",
      action: "delete",
      total: 2,
    });
    expect(world.pending[0]).toMatchObject({
      type: "contacts",
      input: { action: "delete", contactIds: [ana.id, bia.id] },
    });
    await world.contacts.bulkDelete(
      world.access.accountId,
      [ana.id, bia.id],
      SYSTEM_ORIGIN,
    );

    // Approved twice: nobody is left to delete.
    await expect(
      world.approve(CONTACTS_ACTIONS, answer.actionId),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTACT_NOT_FOUND });
  });

  it("needs the agent of the connection", async () => {
    const tool = CONTACTS_ACTIONS.find(({ name }) => name === "tags_create")!;
    await expect(
      toTool(tool).run(
        { label: "Novo", color: "blue" },
        {
          access: world.access,
          agent: null,
          signal: new AbortController().signal,
        },
      ),
    ).rejects.toMatchObject({ code: ErrorCodes.AGENT_REQUIRED });
  });
});
