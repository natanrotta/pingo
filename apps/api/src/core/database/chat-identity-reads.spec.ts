import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { findChatIdentityUses } from "@test/chat-identity-scanner";

/**
 * Who a person is (phone, the channel's ids, name, photo) is the contact's and
 * its identities' (`chat-person.ts`): `chat` lost those columns (contacts,
 * Etapa 4c; `chat-identity.db.spec.ts` checks the database). Nothing may name
 * them again: Prisma's types refuse it, and this reads the raw SQL. A group's
 * name and photo stay on the chat. The connector has its twin
 * (`chat_identity_reads_test.go`).
 */
const SRC = join(__dirname, "..", "..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      const skipped = dir === SRC && ["generated", "test"].includes(name);
      return skipped ? [] : sources(path);
    }
    return name.endsWith(".ts") && !name.endsWith(".spec.ts") ? [path] : [];
  });
}

describe("the identity columns chat lost", () => {
  // It parses every source file, which takes seconds on a slow machine.
  it("are named nowhere", { timeout: 30_000 }, () => {
    const found = sources(SRC).flatMap((path) =>
      findChatIdentityUses(readFileSync(path, "utf8"))
        // A read of every column reads none of them now.
        .filter((use) => use.column !== "*")
        .map((use) => `${relative(SRC, path)} | ${use.owner}: ${use.column}`),
    );
    expect(found).toEqual([]);
  });
});

describe("findChatIdentityUses", () => {
  const columnsOf = (source: string) =>
    findChatIdentityUses(source).map(
      ({ owner, column }) => `${owner}:${column}`,
    );

  it("finds an alias of chat in SQL, and a bare column of a chat-only statement", () => {
    expect(
      columnsOf(`
        async function read(tx) {
          return tx.$queryRaw\`SELECT c.username, m.phone FROM chat c JOIN message m ON m.chat_id = c.id\`;
        }
        const update = (tx) => tx.$executeRaw\`UPDATE chat SET bsuid = NULL WHERE id = 1\`;
      `),
    ).toEqual(["read:username", "update:bsuid"]);
  });

  it("ignores the columns of other tables and of DO UPDATE SET", () => {
    expect(
      columnsOf(`
        const a = (tx) => tx.$queryRaw\`SELECT name, phone FROM contact WHERE id = 1\`;
        const b = (tx) => tx.$queryRaw\`SELECT i.username FROM chat c JOIN contact i ON i.id = c.contact_id\`;
      `),
    ).toEqual([]);
    expect(
      columnsOf(`
        const c = (tx) => tx.$queryRaw\`INSERT INTO chat (id, igsid) VALUES (1, 2)
          ON CONFLICT (device_id, igsid) DO UPDATE SET igsid = EXCLUDED.igsid RETURNING id\`;
      `),
    ).toContain("c:igsid");
  });

  it("finds Prisma arguments, spread constants, nested selects and a read of every column", () => {
    expect(
      columnsOf(`
        const PICK = { phone: true };
        class Repo {
          a() { return prisma.chat.findFirst({ select: { ...PICK, id: true } }); }
          b() { return prisma.chat.findMany({ where: { id: "x" } }); }
          c() { return prisma.message.findFirst({ select: { chat: true } }); }
          d() { return prisma.message.findFirst({ select: { chat: { select: { bsuid: true } } } }); }
          e() { return prisma.chat.findFirst({ select: { contact: { select: { name: true } } } }); }
        }
      `),
      // A spread constant is named by the constant, where the column is.
    ).toEqual(["PICK:phone", "Repo.b:*", "Repo.c:*", "Repo.d:bsuid"]);
  });

  it("finds a fragment kept apart with satisfies Prisma.chatSelect", () => {
    expect(
      columnsOf(`
        const FRAGMENT = { username: true } as const satisfies Prisma.chatSelect;
      `),
    ).toEqual(["FRAGMENT:username"]);
  });
});
