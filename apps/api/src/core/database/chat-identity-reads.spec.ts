import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import {
  findChatIdentityUses,
  type IdentityColumn,
} from "@test/chat-identity-scanner";

/**
 * Who a person is (name, phone, photo, the channel's ids) is read from the
 * contact and its identities (`chat-person.ts`), never from the chat's own
 * identity columns (contacts, Etapa 4b). Only the writers still touch those
 * columns, until 4c drops them, and a group's name and photo stay on the chat.
 * The connector has its twin (`chat_identity_reads_test.go`).
 */
interface Allowed {
  file: string;
  owner: string;
  columns: IdentityColumn[];
  why: string;
}

const WRITER = "writer of the chat's keys until 4c";
const ALLOWED: Allowed[] = [
  {
    file: "core/database/chat-person.ts",
    owner: "CHAT_PERSON",
    columns: ["avatar_checked_at", "avatar_key", "name"],
    why: "a group's name and photo; personOf reads them for a group only",
  },
  {
    file: "core/database/open-whatsapp-chat.ts",
    owner: "openWhatsAppChat",
    columns: ["phone"],
    why: WRITER,
  },
  {
    file: "modules/conversations/infrastructure/repository/prisma-conversations.repository.ts",
    owner: "chatSearch",
    columns: ["name"],
    why: "a group is searched by its name, which is the chat's",
  },
  {
    file: "modules/conversations/infrastructure/repository/prisma-message-media.repository.ts",
    owner: "PrismaMessageMediaRepository.setAvatarInternal",
    columns: ["avatar_key"],
    why: "a group's photo is the chat's",
  },
  ...(
    [
      ["resolveChat", ["igsid", "username"]],
      ["lockPersonChat", ["igsid"]],
      ["resolvePersonChat", ["igsid", "username"]],
      ["resolveUsernameChat", ["igsid", "username"]],
      ["adoptUsernameChat", ["igsid", "username"]],
      ["mergeChat", ["name", "username"]],
    ] as const
  ).map(([owner, columns]) => ({
    file: "modules/instagram/infrastructure/repository/instagram-chat.transaction.ts",
    owner,
    columns: [...columns],
    why: WRITER,
  })),
  {
    file: "modules/instagram/infrastructure/repository/prisma-instagram-inbox.repository.ts",
    owner: "PrismaInstagramInboxRepository.saveProfile",
    columns: ["name", "username"],
    why: WRITER,
  },
  {
    file: "modules/instagram/infrastructure/repository/prisma-instagram-interactions.repository.ts",
    owner: "PrismaInstagramInteractionsRepository.chatOfPrivateReply",
    columns: ["username"],
    why: WRITER,
  },
  {
    file: "modules/whatsapp-official/infrastructure/repository/official-chat.transaction.ts",
    owner: "resolveChatRow",
    columns: ["bsuid", "name", "phone", "username"],
    why: WRITER,
  },
  {
    file: "modules/whatsapp-official/infrastructure/repository/official-chat.transaction.ts",
    owner: "mergeChat",
    columns: ["name", "phone", "username"],
    why: WRITER,
  },
  {
    file: "modules/whatsapp-official/infrastructure/repository/prisma-official-inbox.repository.ts",
    owner: "PrismaOfficialInboxRepository.changeIdentity",
    columns: ["bsuid"],
    why: WRITER,
  },
  {
    file: "modules/whatsapp-official/infrastructure/repository/prisma-official-inbox.repository.ts",
    owner: "PrismaOfficialInboxRepository.linkRecipient",
    columns: ["*"],
    why: "compares the keys Meta returned with the chat's, to write them (4c)",
  },
  {
    file: "modules/whatsapp-official/infrastructure/repository/prisma-official-sends.repository.ts",
    owner: "PrismaOfficialSendsRepository.complete",
    columns: ["*"],
    why: "compares the keys Meta returned with the chat's, to write them (4c)",
  },
];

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

describe("reads of the chat's identity columns", () => {
  const found = new Map<string, Set<IdentityColumn>>();
  const keyOf = (file: string, owner: string) => `${file} | ${owner}`;
  for (const path of sources(SRC)) {
    const file = relative(SRC, path);
    for (const use of findChatIdentityUses(readFileSync(path, "utf8"))) {
      const key = keyOf(file, use.owner);
      const columns = found.get(key) ?? new Set<IdentityColumn>();
      columns.add(use.column);
      found.set(key, columns);
    }
  }
  const allowed = new Map(
    ALLOWED.map((entry) => [keyOf(entry.file, entry.owner), entry]),
  );

  it("happen only where the allowlist says, and why", () => {
    const unlisted = [...found].flatMap(([key, columns]) => {
      const entry = allowed.get(key);
      const extra = [...columns].filter(
        (column) => !entry?.columns.includes(column),
      );
      return extra.length > 0 ? [`${key}: ${extra.sort().join(", ")}`] : [];
    });
    expect(unlisted).toEqual([]);
  });

  it("has no stale entry in the allowlist", () => {
    const stale = ALLOWED.flatMap((entry) => {
      const columns = found.get(keyOf(entry.file, entry.owner));
      const unused = entry.columns.filter((column) => !columns?.has(column));
      return unused.length > 0
        ? [`${keyOf(entry.file, entry.owner)}: ${unused.join(", ")}`]
        : [];
    });
    expect(stale).toEqual([]);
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
          return tx.$queryRaw\`SELECT c.name, m.phone FROM chat c JOIN message m ON m.chat_id = c.id\`;
        }
        const update = (tx) => tx.$executeRaw\`UPDATE chat SET avatar_key = NULL WHERE id = 1\`;
      `),
    ).toEqual(["read:name", "update:avatar_key"]);
  });

  it("ignores the columns of other tables and of DO UPDATE SET", () => {
    expect(
      columnsOf(`
        const a = (tx) => tx.$queryRaw\`SELECT name, phone FROM contact WHERE id = 1\`;
        const b = (tx) => tx.$queryRaw\`SELECT ct.name FROM chat c JOIN contact ct ON ct.id = c.contact_id\`;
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
