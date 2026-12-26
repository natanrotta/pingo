import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

/**
 * Every place that writes a contact, a deal, their tags and custom fields, or
 * who has a chat. A new one fails here: it first writes its event in the same
 * transaction (`core/database/append-account-event.ts`), or says below why
 * nobody has to hear of it; then its count goes in the list.
 */
const WRITES: Record<string, Record<string, number>> = {
  // Its callers log: the record's repository and the creation it is part of.
  "api/src/core/database/custom-field-tables.ts": {
    contact_custom_template: 3,
    contact_custom_value: 2,
    deal_custom_template: 3,
    deal_custom_value: 2,
  },
  "api/src/core/database/release-work.ts": { "chat assignee": 1, deal: 1 },
  "api/src/modules/contacts/infrastructure/repository/prisma-contacts.repository.ts":
    { contact: 4, contact_tag: 4 },
  "api/src/modules/conversations/infrastructure/repository/prisma-conversations.repository.ts":
    { "chat assignee": 1 },
  // The photo a channel gave, not an edit: no event.
  "api/src/modules/conversations/infrastructure/repository/prisma-message-media.repository.ts":
    { contact: 2 },
  // A new version of a template, on all its records at once: no event.
  "api/src/modules/custom-fields/infrastructure/repository/prisma-custom-field-templates.repository.ts":
    {
      contact_custom_template: 2,
      contact_custom_value: 1,
      deal_custom_template: 2,
      deal_custom_value: 1,
    },
  // Who calls it logs, in the unit `IDealHistory.atomic`; two only reorder.
  "api/src/modules/pipeline/infrastructure/repository/prisma-deals.repository.ts":
    { deal: 12 },
  "api/src/modules/pipeline/infrastructure/repository/prisma-pipeline-stages.repository.ts":
    { deal: 1 },
  // Asks for the photo again: no event.
  "connector/internal/db/changes.go": { contact: 1 },
};

/** The migrations with a function or a trigger that writes them. */
const MIGRATIONS = [
  "20270109000000_baseline",
  // The answers of a merge and the templates of a new record: part of the
  // merge and of the creation, which are logged.
  "20270130000000_custom_fields",
  "20270131000000_custom_field_versions",
  "20270202000001_account_event",
];

const TABLES =
  "contact|contact_tag|contact_custom_template|contact_custom_value|" +
  "deal|deal_tag|deal_custom_template|deal_custom_value";
const patterns = [
  new RegExp(
    `\\.(${TABLES})\\s*\\.\\s*(?:create|update|upsert|delete)\\w*\\(`,
    "g",
  ),
  new RegExp(
    `(?:INSERT INTO|UPDATE|DELETE FROM)\\s+(?:public\\.)?"?(${TABLES})"?(?![\\w.])`,
    "g",
  ),
];
const CHAT_ASSIGNEE = [
  /\bUPDATE\s+chat\b[^`;]*?\bSET\b[^`;]*?\bassignee_(?:user|agent)_id\s*=/g,
  /\.chat\s*\.\s*(?:create|update|upsert)\w*\([^;]*?\bdata:\s*\{[^}]*?\bassignee_(?:user|agent)_id/g,
];

function writesOf(text: string): Record<string, number> {
  const found: Record<string, number> = {};
  const count = (key: string) => (found[key] = (found[key] ?? 0) + 1);
  for (const pattern of patterns)
    for (const [, table] of text.matchAll(pattern)) count(table!);
  for (const pattern of CHAT_ASSIGNEE)
    text.match(pattern)?.forEach(() => count("chat assignee"));
  return found;
}

const apps = path.resolve("..");
const filesOf = (folder: string, wanted: (file: string) => boolean) =>
  readdirSync(path.join(apps, folder), { recursive: true, encoding: "utf8" })
    .filter(wanted)
    .map((file) => path.posix.join(folder, file));
const read = (file: string) => readFileSync(path.join(apps, file), "utf8");

describe("writes the account's log hears of", () => {
  it("recognizes a write, and not a read", () => {
    expect(
      writesOf(
        "tx.deal.update({}); tx\n .contact_tag\n .createMany({}); prisma.deal.findFirst({})",
      ),
    ).toEqual({ deal: 1, contact_tag: 1 });
    expect(
      writesOf(
        'UPDATE "contact" SET x = 1; SELECT 1 FROM contact; INSERT INTO contact_merge',
      ),
    ).toEqual({ contact: 1 });
    expect(
      writesOf(
        "UPDATE chat SET name = 'x'; UPDATE chat SET assignee_user_id = NULL",
      ),
    ).toEqual({ "chat assignee": 1 });
    expect(
      writesOf("tx.chat.update({ where, data: { assignee_user_id: id } })"),
    ).toEqual({ "chat assignee": 1 });
  });

  it("knows every one in the code", () => {
    const sources = [
      ...filesOf(
        "api/src",
        (file) =>
          file.endsWith(".ts") &&
          !file.endsWith(".spec.ts") &&
          !/(^|\/)(test|generated)\//.test(file),
      ),
      ...filesOf(
        "connector/internal",
        (file) => file.endsWith(".go") && !file.endsWith("_test.go"),
      ),
    ];
    const found = Object.fromEntries(
      sources
        .map((file) => [file, writesOf(read(file))] as const)
        .filter(([, writes]) => Object.keys(writes).length > 0),
    );
    expect(found).toEqual(WRITES);
  });

  it("knows every one in the database's functions", () => {
    const migrations = filesOf("api/prisma/migrations", (file) =>
      file.endsWith("migration.sql"),
    );
    const found = migrations.filter((file) =>
      [...read(file).matchAll(/AS\s+(\$\w*\$)([\s\S]*?)\1/g)].some(
        ([, , body]) => Object.keys(writesOf(body!)).length > 0,
      ),
    );
    expect(found.map((file) => file.split("/").at(-2))).toEqual(MIGRATIONS);
  });
});
