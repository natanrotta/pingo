import { randomUUID } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import { addWhatsAppChat } from "@test/chats";
import { noTestDatabase, seedDevice, type SeededDevice } from "@test/database";
import { PrismaAccountEventRelayRepository } from "./prisma-account-event-relay.repository";

/** Whose an event is, when it does not say so. */
describe.skipIf(noTestDatabase)("the audience of an event (Postgres)", () => {
  const relays = new PrismaAccountEventRelayRepository();
  let device: SeededDevice;
  let agentId: string;

  beforeEach(async () => {
    device = await seedDevice();
    agentId = (
      await prisma.agent.create({
        data: {
          account_id: device.accountId,
          key: "sdr",
          name: "SDR",
          color: 1,
          source: "MCP",
        },
      })
    ).id;
  });
  afterEach(() => device.remove());

  it("a contact is of who has its chats and its open deals", async () => {
    const { accountId, deviceId } = device;
    const chat = await addWhatsAppChat(device, `${randomUUID()}@lid`, {
      name: "Bia",
      assignee_agent_id: agentId,
    });
    const contactId = chat.contact_id!;
    const account_id = accountId;
    const group = await prisma.pipeline_group.create({
      data: {
        account_id,
        name: "Vendas",
        color: "gray",
        emoji: "🚀",
        position: 0,
      },
    });
    const pipeline = await prisma.pipeline.create({
      data: { account_id, group_id: group.id, name: "Inbound", position: 0 },
    });
    const stage = await prisma.pipeline_stage.create({
      data: {
        account_id,
        pipeline_id: pipeline.id,
        name: "Base",
        color: "gray",
        kind: "ENTRY",
        position: 0,
      },
    });
    const addDeal = (status: "OPEN" | "WON") =>
      prisma.deal.create({
        data: {
          account_id: accountId,
          contact_id: contactId,
          pipeline_id: stage.pipeline_id,
          stage_id: stage.id,
          position: randomUUID(),
          status,
          ...(status === "WON" && { closed_at: new Date() }),
        },
      });
    await addDeal("OPEN");
    await addDeal("WON");
    const held = {
      contactId,
      agentId,
      isFree: false,
      pipelineId: null,
      deviceId,
    };
    const holders = await relays.holdersOf(accountId, [contactId]);
    expect(holders).toHaveLength(2);
    expect(holders).toEqual(
      expect.arrayContaining([
        held,
        {
          contactId,
          agentId: null,
          isFree: true,
          pipelineId: stage.pipeline_id,
          deviceId: null,
        },
      ]),
    );
    expect(await relays.holdersOf(randomUUID(), [contactId])).toEqual([]);

    // Deleted with the contact, the chat still says whose it was; one that
    // was deleted before does not.
    await prisma.deal.deleteMany({ where: { contact_id: contactId } });
    const at = new Date();
    await prisma.chat.update({
      where: { id: chat.id },
      data: { deleted_at: at },
    });
    expect(await relays.holdersOf(accountId, [contactId])).toEqual([]);
    await prisma.contact.update({
      where: { id: contactId },
      data: { deleted_at: at },
    });
    expect(await relays.holdersOf(accountId, [contactId])).toEqual([held]);
  });

  it("a chat is of its device, and a handoff of who asked", async () => {
    const { accountId, deviceId } = device;
    const chat = await addWhatsAppChat(device, `${randomUUID()}@lid`);
    const action = await prisma.ai_action.create({
      data: {
        account_id: accountId,
        agent_id: agentId,
        kind: "handoff",
        mode: "DIRECT",
        status: "EXECUTED",
        title: "Repasse",
        args: {},
        code: "1234",
      },
    });
    expect(await relays.devicesOf(accountId, [chat.id])).toEqual(
      new Map([[chat.id, deviceId]]),
    );
    expect(await relays.askersOf(accountId, [action.id])).toEqual(
      new Map([[action.id, agentId]]),
    );
    expect(await relays.devicesOf(randomUUID(), [chat.id])).toEqual(new Map());
    expect(await relays.askersOf(randomUUID(), [action.id])).toEqual(new Map());
    expect(await relays.devicesOf(accountId, [])).toEqual(new Map());
  });
});
