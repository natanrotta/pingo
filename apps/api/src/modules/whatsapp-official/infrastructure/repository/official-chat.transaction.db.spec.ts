import { prisma } from "@core/database/prisma/prisma-client";
import { inTransaction } from "@core/database/transaction";
import {
  identity,
  inbound,
  seedOfficial,
} from "@modules/whatsapp-official/test/official.seed";
import { noTestDatabase } from "@test/database";
import { resolveChat } from "./official-chat.transaction";
import { PrismaOfficialInboxRepository } from "./prisma-official-inbox.repository";

const at = (time: string): Date => new Date(`2026-01-01T${time}:00.000Z`);

describe.skipIf(noTestDatabase)("resolveChat (Postgres)", () => {
  const inbox = new PrismaOfficialInboxRepository();
  let device: Awaited<ReturnType<typeof seedOfficial>>;

  beforeEach(async () => {
    device = await seedOfficial();
  });
  afterEach(() => device.remove());

  const people = async () =>
    (
      await prisma.contact.findMany({
        where: { account_id: device.accountId, deleted_at: null },
        include: { identities: true },
        orderBy: { created_at: "asc" },
      })
    ).map((contact) =>
      contact.identities
        .map((i) => `${i.identifier_type}:${i.external_id}`)
        .sort(),
    );

  // As before 4c: a message older than what the chat heard last changes
  // nothing of who the person is.
  it("takes nothing from a late message that names a previous BSUID: no phone, no merge", async () => {
    await inbox.saveInbound(
      device,
      inbound(identity("BR.1", "5511"), { occurredAt: at("12:01") }),
    );
    await inbox.saveInbound(
      device,
      inbound(identity("BR.2", "5522"), { occurredAt: at("12:05") }),
    );
    const before = await people();
    const chat = await prisma.chat.findFirstOrThrow({
      where: {
        device_id: device.deviceId,
        contact: { identities: { some: { external_id: "BR.2" } } },
      },
    });

    const found = await inTransaction((tx) =>
      resolveChat(tx, device, identity("BR.2", "5511"), {
        seenAt: at("12:00"),
        previousBsuid: "BR.1",
      }),
    );

    expect(found).toBe(chat.id);
    expect(await people()).toEqual(before);
    expect(before).toEqual([
      ["BSUID:BR.1", "PHONE:5511"],
      ["BSUID:BR.2", "PHONE:5522"],
    ]);
  });
});
