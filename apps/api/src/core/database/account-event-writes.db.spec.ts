import { randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import { prisma } from "@core/database/prisma/prisma-client";
import {
  agentOrigin,
  type AssigneeTarget,
  SYSTEM_ORIGIN,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import type { CreateAiActionData } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import { PrismaAiActionsRepository } from "@modules/ai-actions/infrastructure/repository/prisma-ai-actions.repository";
import { PrismaConversationsRepository } from "@modules/conversations/infrastructure/repository/prisma-conversations.repository";
import { addWhatsAppChat } from "@test/chats";
import { noTestDatabase, seedDevice, type SeededDevice } from "@test/database";
import { releaseMemberWork } from "./active-member";
import { appendDealsRemoved } from "./append-deals-removed";

/** What the writers that live outside the repositories of a contact or a deal
 *  leave in the log: the triggers, the SQL functions and the people who go. */
describe.skipIf(noTestDatabase)(
  "writes of the account's log (Postgres)",
  () => {
    let device: SeededDevice;
    let place: { pipeline_id: string; stage_id: string };

    const lines = () =>
      prisma.account_event.findMany({
        where: { account_id: device.accountId },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
      });
    const forget = () =>
      prisma.account_event.deleteMany({
        where: { account_id: device.accountId },
      });
    const addUser = async (name = "Ana") =>
      (
        await prisma.user.create({
          data: {
            memberships: {
              create: { account_id: device.accountId, role: "ADMIN" },
            },
            account_id: device.accountId,
            name,
            email: `${randomUUID()}@db.spec`,
          },
        })
      ).id;
    const addAgent = async (name = "SDR") =>
      (
        await prisma.agent.create({
          data: {
            account_id: device.accountId,
            key: randomUUID(),
            name,
            color: 1,
            source: "MCP",
          },
        })
      ).id;
    const addChat = (jid = `${randomUUID()}@lid`) =>
      addWhatsAppChat(device, jid, { name: "Bia" });
    const addDeal = async (
      contactId: string,
      data: { status?: "OPEN" | "WON"; assignee_user_id?: string } = {},
    ) =>
      (
        await prisma.deal.create({
          data: {
            account_id: device.accountId,
            contact_id: contactId,
            position: randomUUID(),
            ...place,
            ...data,
            ...(data.status === "WON" && { closed_at: new Date() }),
          },
        })
      ).id;
    const say = (chatId: string) =>
      prisma.message.create({
        data: {
          account_id: device.accountId,
          device_id: device.deviceId,
          chat_id: chatId,
          type: "INBOUND",
          content_type: "text",
          content: "{}",
          wa_message_id: randomUUID(),
          occurred_at: new Date(),
        },
      });

    beforeEach(async () => {
      device = await seedDevice();
      const account_id = device.accountId;
      const group = await prisma.pipeline_group.create({
        data: {
          account_id,
          name: "G",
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
      place = { pipeline_id: pipeline.id, stage_id: stage.id };
    });
    afterEach(() => device.remove());

    describe("the start of a conversation", () => {
      it("is told once, on the contact, when there is no open deal", async () => {
        const chat = await addChat();
        await addDeal(chat.contact_id!, { status: "WON" });
        await forget();
        await say(chat.id);
        await say(chat.id);
        expect(await lines()).toEqual([
          expect.objectContaining({
            type: "chat.started",
            contact_id: chat.contact_id,
            chat_id: chat.id,
            deal_id: null,
            source: "system",
            payload: {
              by: "contact",
              channel: "WHATSAPP",
              chatId: chat.id,
              deviceId: device.deviceId,
              isGroup: false,
            },
          }),
        ]);
      });

      it("of the notifier with who approves is not of the account", async () => {
        await prisma.device.update({
          where: { id: device.deviceId },
          data: { is_notifier: true },
        });
        const chat = await addChat();
        await forget();
        await say(chat.id);
        expect(await lines()).toEqual([]);
      });

      it("is told on each open deal, all as one, with who has it", async () => {
        const chat = await addChat();
        const userId = await addUser();
        const mine = await addDeal(chat.contact_id!, {
          assignee_user_id: userId,
        });
        const free = await addDeal(chat.contact_id!);
        await forget();
        const message = await say(chat.id);
        const told = await lines();
        expect(told).toHaveLength(2);
        expect(told).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              deal_id: mine,
              pipeline_id: place.pipeline_id,
              assignee_user_id: userId,
              batch_id: message.id,
            }),
            expect.objectContaining({
              deal_id: free,
              assignee_user_id: null,
              batch_id: message.id,
            }),
          ]),
        );
      });

      it("is nothing in a group", async () => {
        const group = await addWhatsAppChat(device, `${randomUUID()}@g.us`, {
          name: "Grupo",
        });
        await say(group.id);
        expect(await lines()).toEqual([]);
      });
    });

    it("tells the contact a channel creates, and only that one time", async () => {
      const jid = `${randomUUID()}@lid`;
      const chat = await addChat(jid);
      expect(await lines()).toEqual([
        expect.objectContaining({
          type: "contact.created",
          contact_id: chat.contact_id,
          chat_id: chat.id,
          source: "system",
          actor_user_id: null,
          payload: { source: "CHANNEL" },
        }),
      ]);
    });

    it("tells the name and the phone a channel gives a contact that was there", async () => {
      const jid = "5511987654321@s.whatsapp.net";
      const chat = await addWhatsAppChat(device, jid, { name: "Bia" });
      await prisma.contact.update({
        where: { id: chat.contact_id! },
        data: { phone_id: null },
      });
      await forget();
      const heard = (name: string) =>
        prisma.$executeRaw`SELECT resolve_chat_contact(${chat.id}, NULL, '5511987654321', NULL, NULL, NULL, ${name})`;
      await heard("Bia Souza");
      await heard("Bia Souza");
      expect(await lines()).toEqual([
        expect.objectContaining({
          type: "contact.updated",
          contact_id: chat.contact_id,
          chat_id: chat.id,
          source: "system",
          payload: { fields: ["name", "phone"] },
        }),
      ]);
    });

    it("copies what the version before this one still writes", async () => {
      await prisma.crm_event.createMany({
        data: [
          {
            id: randomUUID(),
            account_id: device.accountId,
            deal_id: "d1",
            contact_id: "c1",
            type: "ACTION_REQUIRED",
            source: "mcp",
            payload: { mode: "handoff", kind: "handoff", title: "Desconto" },
            occurred_at: new Date(),
          },
        ],
        skipDuplicates: true,
      });
      expect(await lines()).toEqual([
        expect.objectContaining({
          type: "handoff.opened",
          deal_id: "d1",
          contact_id: "c1",
          payload: { title: "Desconto" },
        }),
      ]);

      await forget();
      const occurred_at = new Date();
      await prisma.crm_event.createMany({
        data: ["d1", "d2"].map((deal_id) => ({
          id: randomUUID(),
          account_id: device.accountId,
          deal_id,
          contact_id: "c1",
          type: "CHAT_STARTED" as const,
          source: "system",
          payload: { by: "contact", channel: "WHATSAPP", chat_id: "chat-1" },
          occurred_at,
        })),
      });
      const started = await lines();
      expect(started).toHaveLength(2);
      expect(started[0]).toMatchObject({
        type: "chat.started",
        chat_id: "chat-1",
        payload: { by: "contact", channel: "WHATSAPP", chatId: "chat-1" },
      });
      // One start, whatever the number of deals.
      expect(started[0]!.batch_id).toBeTruthy();
      expect(started[1]!.batch_id).toBe(started[0]!.batch_id);
    });

    it("tells a merge on the contact that stays", async () => {
      const [from, into] = [
        await addChat(),
        await prisma.contact.create({
          data: { account_id: device.accountId, name: "Bia", source: "MANUAL" },
        }),
      ];
      await forget();
      await prisma.$executeRaw`SELECT merge_contacts(${from.contact_id}, ${into.id}, ${from.id})`;
      expect(await lines()).toEqual([
        expect.objectContaining({
          type: "contact.merged",
          contact_id: into.id,
          chat_id: from.id,
          source: "system",
          payload: { fromContactId: from.contact_id },
        }),
      ]);
    });

    describe("who has a chat", () => {
      const conversations = new PrismaConversationsRepository();

      it("is told when it changes, with who had it, and not when it stays", async () => {
        const chat = await addChat();
        const userId = await addUser();
        const agentId = await addAgent();
        await forget();
        const assign = (target: AssigneeTarget) =>
          conversations.setAssignee(
            device.accountId,
            chat.id,
            target,
            userOrigin(userId),
          );
        await assign(null);
        await assign({ type: "user", userId });
        await assign({ type: "user", userId });
        await assign({ type: "agent", agentId });

        const ana = { type: "user", id: userId, name: "Ana" };
        const sdr = { type: "agent", id: agentId, name: "SDR", color: 1 };
        const where = {
          channel: "WHATSAPP",
          chatId: chat.id,
          deviceId: device.deviceId,
          isGroup: false,
        };
        expect(await lines()).toEqual([
          expect.objectContaining({
            type: "chat.assigned",
            chat_id: chat.id,
            contact_id: chat.contact_id,
            actor_user_id: userId,
            source: "dashboard",
            assignee_user_id: userId,
            payload: { to: ana, from: null, taken: true, ...where },
          }),
          expect.objectContaining({
            assignee_user_id: null,
            assignee_agent_id: agentId,
            payload: { to: sdr, from: ana, taken: false, ...where },
          }),
        ]);
      });

      it("is told once when an agent claims a free one", async () => {
        const chat = await addChat();
        const agentId = await addAgent();
        await forget();
        const claim = () =>
          conversations.claimChatForAgent(device.accountId, chat.id, agentId);
        await claim();
        await claim();
        expect(await lines()).toEqual([
          expect.objectContaining({
            type: "chat.assigned",
            actor_agent_id: agentId,
            source: "mcp",
            assignee_agent_id: agentId,
            payload: expect.objectContaining({ from: null, taken: true }),
          }),
        ]);
      });
    });

    it("tells every deal and chat a person who leaves gives back, as one", async () => {
      const [admin, leaving] = [await addUser(), await addUser("Bruno")];
      const chat = await addChat();
      await prisma.chat.update({
        where: { id: chat.id },
        data: { assignee_user_id: leaving },
      });
      const deal = await addDeal(chat.contact_id!, {
        assignee_user_id: leaving,
      });
      await addDeal(chat.contact_id!, { assignee_user_id: admin });
      await forget();
      await prisma.$transaction((tx) =>
        releaseMemberWork(tx, device.accountId, leaving, userOrigin(admin)),
      );
      const told = await lines();
      expect(told).toHaveLength(2);
      expect(new Set(told.map(({ batch_id }) => batch_id)).size).toBe(1);
      const back = {
        to: null,
        from: { type: "user", id: leaving, name: "Bruno" },
        taken: false,
      };
      expect(told).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: "deal.assigned",
            deal_id: deal,
            pipeline_id: place.pipeline_id,
            actor_user_id: admin,
            batch_id: expect.any(String),
            payload: back,
          }),
          expect.objectContaining({
            type: "chat.assigned",
            chat_id: chat.id,
            payload: {
              ...back,
              channel: "WHATSAPP",
              chatId: chat.id,
              deviceId: device.deviceId,
              isGroup: false,
            },
          }),
        ]),
      );
    });

    it("tells a deal removed while it was being moved, in its new stage", async () => {
      const { contact_id } = await addChat();
      const dealId = await addDeal(contact_id!);
      const next = await prisma.pipeline_stage.create({
        data: {
          account_id: device.accountId,
          pipeline_id: place.pipeline_id,
          name: "Proposta",
          color: "blue",
          kind: "CUSTOM",
          position: 9,
        },
      });
      await forget();

      let moved = () => {};
      const isMoved = new Promise<void>((resolve) => (moved = resolve));
      const move = prisma.$transaction(async (tx) => {
        await tx.deal.update({
          where: { id: dealId },
          data: { stage_id: next.id },
        });
        moved();
        await setTimeout(300);
      });
      await isMoved;
      await prisma.$transaction((tx) =>
        appendDealsRemoved(
          tx,
          device.accountId,
          { contactIds: [contact_id!] },
          SYSTEM_ORIGIN,
        ),
      );
      await move;

      expect(await lines()).toMatchObject([
        {
          type: "deal.removed",
          deal_id: dealId,
          payload: { stageName: "Proposta" },
        },
      ]);
    });

    it("tells what an agent asked for and the answer, on the deal and its contact", async () => {
      const actions = new PrismaAiActionsRepository();
      const chat = await addChat();
      const dealId = await addDeal(chat.contact_id!);
      const [userId, agentId] = [await addUser(), await addAgent()];
      await forget();
      const ask = async (data: Partial<CreateAiActionData> = {}) =>
        (await actions.create({
          accountId: device.accountId,
          agentId,
          tokenId: null,
          kind: "move_deal",
          mode: "approval",
          status: "pending",
          title: "Mover negócio",
          args: {},
          code: randomUUID().slice(0, 4),
          dealId,
          ...data,
        }))!;
      const asked = await ask();
      await ask({ mode: "direct", status: "executed" });
      const answer = (status: "refused" | "approved") =>
        actions.transition(device.accountId, asked.id, ["pending"], {
          status,
          decidedVia: "dashboard",
          decidedByUserId: userId,
          decidedAt: new Date(),
          event: { type: "decided" },
        });
      await answer("refused");
      // Already answered: nothing changes, nothing is told.
      expect(await answer("approved")).toBeNull();

      const about = {
        deal_id: dealId,
        pipeline_id: place.pipeline_id,
        contact_id: chat.contact_id,
        ai_action_id: asked.id,
      };
      expect(await lines()).toEqual([
        expect.objectContaining({
          ...about,
          type: "action.requested",
          actor_agent_id: agentId,
          source: agentOrigin(agentId).source,
          payload: { kind: "move_deal", title: "Mover negócio" },
        }),
        expect.objectContaining({
          ...about,
          type: "action.decided",
          actor_user_id: userId,
          source: "dashboard",
          payload: { kind: "move_deal", outcome: "refused", via: "dashboard" },
        }),
      ]);
    });
  },
);
