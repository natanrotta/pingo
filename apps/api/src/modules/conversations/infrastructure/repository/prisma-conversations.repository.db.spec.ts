import {
  SYSTEM_ORIGIN,
  userOrigin,
} from "@modules/activity/domain/value-object/actor";
import { randomUUID } from "node:crypto";
import {
  metaErrorReason,
  metaErrorRule,
  type InboxAssigneeFilter,
} from "@pingo/shared-types";
import {
  mergeChatActivity,
  recordChatActivity,
} from "@core/database/chat-activity";
import { prisma } from "@core/database/prisma/prisma-client";
import { reactionContent } from "@core/database/save-message-reaction";
import type { chat as PrismaChat, Prisma } from "@generated/prisma/client";
import {
  noTestDatabase,
  seedDevice,
  type SeededDevice,
  seedOfficialDevice,
} from "@test/database";
import { addPersonChat, addWhatsAppChat } from "@test/chats";
import { PrismaConversationsRepository } from "./prisma-conversations.repository";

type MessageData = Partial<Prisma.messageUncheckedCreateInput>;

describe.skipIf(noTestDatabase)(
  "PrismaConversationsRepository (Postgres)",
  () => {
    const sut = new PrismaConversationsRepository();
    let device: SeededDevice;
    let other: SeededDevice;

    const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 12, minute));
    const contentOf = (text: string) => JSON.stringify({ text });

    const messageOf = (
      chat: PrismaChat,
      text: string,
      minute: number,
      data: MessageData = {},
    ): Prisma.messageUncheckedCreateInput => ({
      account_id: chat.account_id,
      device_id: chat.device_id,
      chat_id: chat.id,
      type: "INBOUND",
      content_type: "text",
      content: contentOf(text),
      raw: "raw",
      wa_message_id: randomUUID(),
      sender_jid: chat.jid,
      occurred_at: at(minute),
      ...data,
    });
    const add = (
      chat: PrismaChat,
      text: string,
      minute: number,
      data?: MessageData,
    ) =>
      // As every writer of `message` does: the row, then what it changes in
      // its chat (`recordChatActivity`), in one transaction.
      prisma.$transaction(async (tx) => {
        const message = await tx.message.create({
          data: messageOf(chat, text, minute, data),
        });
        await recordChatActivity(tx, {
          chatId: message.chat_id,
          direction: message.type,
          contentType: message.content_type,
          waMessageId: message.wa_message_id,
          occurredAt: message.occurred_at,
        });
        return message;
      });

    const addChat = (
      { accountId, deviceId }: SeededDevice,
      jid: string,
      minute = 0,
    ) =>
      addWhatsAppChat({ accountId, deviceId }, jid, {
        last_message_at: at(minute),
      });
    const chatRow = ({ id }: { id: string }) =>
      prisma.chat.findUniqueOrThrow({ where: { id } });
    const unread = async (chat: { id: string }) =>
      (await chatRow(chat)).unread_count;

    beforeEach(async () => {
      [device, other] = await Promise.all([seedDevice(), seedDevice()]);
    });
    afterEach(async () => {
      // A user of one account can also have a seat in the other. Parallel
      // cascades then lock the same membership and user in opposite order.
      await device.remove();
      await other.remove();
    });

    describe("who a chat is with", () => {
      const addUser = ({ accountId }: SeededDevice, name = "Ana") =>
        prisma.user.create({
          data: {
            memberships: { create: { account_id: accountId, role: "ADMIN" } },
            account_id: accountId,
            name,
            email: `${randomUUID()}@example.com`,
            avatar_ref: "user-12",
          },
        });
      const addAgent = (
        { accountId }: SeededDevice,
        data: { name?: string; color?: number; deleted_at?: Date } = {},
      ) =>
        prisma.agent.create({
          data: {
            account_id: accountId,
            key: randomUUID(),
            name: "Vendas",
            source: "DASHBOARD",
            ...data,
          },
        });
      const assigneeOf = async ({ id }: { id: string }) => {
        const { assignee_user_id: user, assignee_agent_id: agent } =
          await chatRow({ id });
        return { user, agent };
      };
      const shown = async (
        { id }: { id: string },
        accountId = device.accountId,
      ) => (await sut.findChatPreviews(accountId, [id]))[0]?.toJSON().assignee;

      it("assigns by active membership and rejects a revoked home seat", async () => {
        const user = await addUser(other);
        const chat = await addChat(device, "seat@lid");
        const target = { type: "user" as const, userId: user.id };
        await prisma.account_membership.create({
          data: {
            account_id: device.accountId,
            user_id: user.id,
            role: "ADMIN",
          },
        });
        expect(
          await sut.setAssignee(
            device.accountId,
            chat.id,
            target,
            SYSTEM_ORIGIN,
          ),
        ).toBe("set");
        await prisma.account_membership.updateMany({
          where: { user_id: user.id },
          data: { deleted_at: new Date() },
        });
        const home = await addChat(other, "home@lid");
        expect(
          await sut.setAssignee(
            other.accountId,
            home.id,
            target,
            SYSTEM_ORIGIN,
          ),
        ).toBe("assignee_not_found");
      });

      it("is nobody until somebody is given it", async () => {
        const chat = await addChat(device, "ana@lid");
        expect(await shown(chat)).toBeNull();
        const found = await sut.findChatById(
          device.accountId,
          device.deviceId,
          chat.id,
        );
        expect(found?.assignee).toBeNull();
      });

      it("gives it to the user, to an agent and to nobody, one at a time", async () => {
        const chat = await addChat(device, "ana@lid");
        const user = await addUser(device);
        const agent = await addAgent(device, { color: 4 });

        await expect(
          sut.setAssignee(
            device.accountId,
            chat.id,
            {
              type: "user",
              userId: user.id,
            },
            SYSTEM_ORIGIN,
          ),
        ).resolves.toBe("set");
        expect(await assigneeOf(chat)).toEqual({ user: user.id, agent: null });
        expect(await shown(chat)).toEqual({
          type: "user",
          id: user.id,
          name: "Ana",
          avatarRef: "user-12",
        });

        await sut.setAssignee(
          device.accountId,
          chat.id,
          {
            type: "agent",
            agentId: agent.id,
          },
          SYSTEM_ORIGIN,
        );
        expect(await assigneeOf(chat)).toEqual({ user: null, agent: agent.id });
        expect(await shown(chat)).toEqual({
          type: "agent",
          id: agent.id,
          name: "Vendas",
          color: 4,
        });
        const [found] = await sut.findChatsById(
          device.accountId,
          device.deviceId,
          [chat.id],
        );
        expect(found?.assignee).toEqual({
          type: "agent",
          id: agent.id,
          key: agent.key,
          name: "Vendas",
          color: 4,
        });

        await sut.setAssignee(device.accountId, chat.id, null, SYSTEM_ORIGIN);
        expect(await assigneeOf(chat)).toEqual({ user: null, agent: null });
      });

      it("keeps the name and the colour of an agent that was deleted", async () => {
        const chat = await addChat(device, "ana@lid");
        const agent = await addAgent(device, { name: "Antigo", color: 7 });
        await sut.setAssignee(
          device.accountId,
          chat.id,
          {
            type: "agent",
            agentId: agent.id,
          },
          SYSTEM_ORIGIN,
        );
        await prisma.agent.update({
          where: { id: agent.id },
          data: { deleted_at: new Date() },
        });
        expect(await shown(chat)).toMatchObject({ name: "Antigo", color: 7 });
      });

      it("lists the inbox of the user, of one agent, or of nobody", async () => {
        const [withUser, withAgent, withNobody] = await Promise.all([
          addChat(device, "ana@lid", 1),
          addChat(device, "bia@lid", 2),
          addChat(device, "caio@lid", 3),
        ]);
        const user = await addUser(device);
        const agent = await addAgent(device);
        await sut.setAssignee(
          device.accountId,
          withUser.id,
          {
            type: "user",
            userId: user.id,
          },
          SYSTEM_ORIGIN,
        );
        await sut.setAssignee(
          device.accountId,
          withAgent.id,
          {
            type: "agent",
            agentId: agent.id,
          },
          SYSTEM_ORIGIN,
        );
        const inbox = async (
          assignee: InboxAssigneeFilter,
          accountId = device.accountId,
        ) =>
          (
            await sut.listInbox(accountId, { tab: "all", assignee, limit: 50 })
          ).chats.map(({ id }) => id);

        expect(await inbox("user")).toEqual([withUser.id]);
        expect(await inbox("agent")).toEqual([withAgent.id]);
        expect(await inbox("both")).toEqual([withAgent.id, withUser.id]);
        expect(await inbox("both", other.accountId)).toEqual([]);
        expect(await inbox({ userId: user.id })).toEqual([withUser.id]);
        expect(await inbox({ userId: randomUUID() })).toEqual([]);
        const owners = await sut.listInboxAssignees(device.accountId, [
          device.deviceId,
        ]);
        expect(owners.map(({ id }) => id)).toEqual([user.id, agent.id]);
        expect(await sut.listInboxAssignees(device.accountId, [])).toEqual([]);
        expect(await sut.listInboxAssignees(other.accountId)).toEqual([]);
        expect(await inbox({ agentId: agent.id })).toEqual([withAgent.id]);
        expect(await inbox("none")).toEqual([withNobody.id]);
        // Never another account's, even by the id of its agent.
        expect(await inbox({ agentId: agent.id }, other.accountId)).toEqual([]);
      });

      it("writes nothing when the chat is already with who is asked", async () => {
        const chat = await addChat(device, "ana@lid");
        const user = await addUser(device);
        const toUser = { type: "user", userId: user.id } as const;
        await sut.setAssignee(device.accountId, chat.id, toUser, SYSTEM_ORIGIN);
        const before = (await chatRow(chat)).updated_at;

        await expect(
          sut.setAssignee(device.accountId, chat.id, toUser, SYSTEM_ORIGIN),
        ).resolves.toBe("set");
        expect((await chatRow(chat)).updated_at).toEqual(before);
      });

      it("never gives a chat of another account, a deleted one, or to a user of another account", async () => {
        const chat = await addChat(device, "ana@lid");
        const user = await addUser(device);
        const stranger = await addUser(other);
        const toUser = { type: "user", userId: user.id } as const;

        await expect(
          sut.setAssignee(
            other.accountId,
            chat.id,
            {
              type: "user",
              userId: stranger.id,
            },
            SYSTEM_ORIGIN,
          ),
        ).resolves.toBe("chat_not_found");
        await expect(
          sut.setAssignee(
            device.accountId,
            chat.id,
            {
              type: "user",
              userId: stranger.id,
            },
            SYSTEM_ORIGIN,
          ),
        ).resolves.toBe("assignee_not_found");
        await expect(
          sut.setAssignee(
            device.accountId,
            randomUUID(),
            toUser,
            SYSTEM_ORIGIN,
          ),
        ).resolves.toBe("chat_not_found");
        expect(await assigneeOf(chat)).toEqual({ user: null, agent: null });

        await sut.deleteChat(
          device.accountId,
          chat.id,
          new Date(),
          SYSTEM_ORIGIN,
        );
        await expect(
          sut.setAssignee(device.accountId, chat.id, toUser, SYSTEM_ORIGIN),
        ).resolves.toBe("chat_not_found");
      });

      it("an agent takes a chat that is with nobody, and only that one", async () => {
        const [free, mine, users, theirs] = await Promise.all(
          ["a@lid", "b@lid", "c@lid", "d@lid"].map((jid) =>
            addChat(device, jid),
          ),
        );
        const user = await addUser(device);
        const [agent, another] = [
          await addAgent(device),
          await addAgent(device),
        ];
        const claim = (chat: { id: string }, accountId = device.accountId) =>
          sut.claimChatForAgent(accountId, chat.id, agent.id);
        await sut.setAssignee(
          device.accountId,
          mine!.id,
          {
            type: "agent",
            agentId: agent.id,
          },
          SYSTEM_ORIGIN,
        );
        await sut.setAssignee(
          device.accountId,
          users!.id,
          {
            type: "user",
            userId: user.id,
          },
          SYSTEM_ORIGIN,
        );
        await sut.setAssignee(
          device.accountId,
          theirs!.id,
          {
            type: "agent",
            agentId: another.id,
          },
          SYSTEM_ORIGIN,
        );

        await expect(claim(free!)).resolves.toBe("claimed");
        await expect(claim(mine!)).resolves.toBe("own");
        await expect(claim(users!)).resolves.toBe("taken");
        await expect(claim(theirs!)).resolves.toBe("taken");
        await expect(claim(free!, other.accountId)).resolves.toBe(
          "chat_not_found",
        );

        expect(await assigneeOf(free!)).toEqual({
          user: null,
          agent: agent.id,
        });
        expect(await assigneeOf(users!)).toEqual({
          user: user.id,
          agent: null,
        });
        expect(await assigneeOf(theirs!)).toEqual({
          user: null,
          agent: another.id,
        });
      });

      it("only one of two agents that ask at once takes the chat", async () => {
        const chat = await addChat(device, "ana@lid");
        const agents = await Promise.all([addAgent(device), addAgent(device)]);

        const claims = await Promise.all(
          agents.map(({ id }) =>
            sut.claimChatForAgent(device.accountId, chat.id, id),
          ),
        );

        expect([...claims].sort()).toEqual(["claimed", "taken"]);
      });

      it("counts the live chats of each agent, and hands them all to the user", async () => {
        const chats = await Promise.all(
          ["a@lid", "b@lid", "c@lid", "d@lid"].map((jid) =>
            addChat(device, jid),
          ),
        );
        const [first, second, deleted, others] = chats;
        const user = await addUser(device);
        await addUser(other);
        const [agent, another] = [
          await addAgent(device),
          await addAgent(device),
        ];
        for (const chat of [first!, second!, deleted!]) {
          await sut.claimChatForAgent(device.accountId, chat.id, agent.id);
        }
        await sut.claimChatForAgent(device.accountId, others!.id, another.id);
        await sut.deleteChat(
          device.accountId,
          deleted!.id,
          new Date(),
          SYSTEM_ORIGIN,
        );

        expect(await sut.countChatsByAgent(device.accountId)).toEqual(
          new Map([
            [agent.id, 2],
            [another.id, 1],
          ]),
        );
        expect(await sut.countChatsByAgent(other.accountId)).toEqual(new Map());

        await prisma.account_event.deleteMany({
          where: { account_id: device.accountId },
        });
        const origin = userOrigin(user.id);
        await expect(
          sut.releaseAgentChats(other.accountId, agent.id, origin),
        ).resolves.toBe(0);
        await expect(
          sut.releaseAgentChats(device.accountId, agent.id, origin),
        ).resolves.toBe(2);

        for (const chat of [first!, second!]) {
          expect(await assigneeOf(chat)).toEqual({ user: null, agent: null });
        }
        const lines = await prisma.account_event.findMany({
          where: { account_id: device.accountId },
        });
        expect(lines.map(({ chat_id }) => chat_id).sort()).toEqual(
          [first!.id, second!.id].sort(),
        );
        expect(lines[0]).toMatchObject({
          type: "chat.assigned",
          actor_user_id: user.id,
          batch_id: lines[1]!.batch_id,
          payload: {
            to: null,
            from: { type: "agent", id: agent.id },
            taken: false,
            channel: "WHATSAPP",
          },
        });
        expect(await assigneeOf(others!)).toEqual({
          user: null,
          agent: another.id,
        });
        expect(await sut.countChatsByAgent(device.accountId)).toEqual(
          new Map([[another.id, 1]]),
        );
      });

      it("a message says which agent sent it, even one deleted since", async () => {
        const chat = await addChat(device, "ana@lid");
        const agent = await addAgent(device, { name: "Vendas", color: 2 });
        const foreign = await addAgent(other);
        const sent = (data: MessageData) =>
          add(chat, "oi", 1, {
            type: "OUTBOUND",
            status: "SERVER_ACK",
            ...data,
          });
        const [byAgent, byNobody, byForeign] = [
          await sent({ sent_by_agent_id: agent.id }),
          await sent({}),
          // An id of another account's agent names nobody here.
          await sent({ sent_by_agent_id: foreign.id }),
        ];
        await prisma.agent.update({
          where: { id: agent.id },
          data: { deleted_at: new Date() },
        });

        const messages = await sut.findMessages(
          device.accountId,
          device.deviceId,
          [byAgent.id, byNobody.id, byForeign.id],
        );
        const agentOf = (id: string) =>
          messages.find((message) => message.id === id)?.toJSON().sentByAgent;

        expect(agentOf(byAgent.id)).toEqual({
          id: agent.id,
          name: "Vendas",
          color: 2,
        });
        expect(agentOf(byNobody.id)).toBeNull();
        expect(agentOf(byForeign.id)).toBeNull();
      });
    });

    const previews = async (
      deviceIds: string[],
      search?: string,
      accountId = device.accountId,
    ) =>
      (
        await sut.listInbox(accountId, {
          deviceIds,
          tab: "all",
          search,
          limit: 50,
        })
      ).chats.map((preview) => preview.toJSON());
    /** Another device of the same account. */
    const addSibling = async ({
      accountId,
    }: SeededDevice): Promise<SeededDevice> => {
      const sibling = await prisma.device.create({
        data: {
          account_id: accountId,
          name: randomUUID(),
          whatsapp: { create: {} },
          signing_secret: "secret",
        },
      });
      return {
        accountId,
        deviceId: sibling.id,
        remove: () => prisma.device.delete({ where: { id: sibling.id } }),
      };
    };
    /** A person chat with its contact, as its writer leaves it: the contact
     *  takes the channel's name and phone. */
    const addPerson = async (
      seeded: SeededDevice,
      jid: string,
      data: { name?: string; phone?: string; minute?: number } = {},
    ) =>
      addWhatsAppChat(seeded, jid, {
        name: data.name,
        phone: data.phone,
        last_message_at: at(data.minute ?? 0),
      });
    const lastText = async () =>
      (await previews([device.deviceId]))[0]?.lastMessage?.content?.text;

    it("lists only the devices asked for, newest first, each with its message", async () => {
      const sibling = await addSibling(device);
      const third = await addSibling(device);
      await add(await addChat(device, "a@lid", 1), "mine", 1);
      await add(await addChat(sibling, "a@lid", 2), "theirs", 2);
      await add(await addChat(third, "a@lid", 3), "secret", 3);
      await add(await addChat(other, "a@lid", 4), "another account", 4);

      expect(
        (await previews([device.deviceId, sibling.deviceId])).map((chat) => [
          chat.deviceId,
          chat.lastMessage?.content?.text,
        ]),
      ).toEqual([
        [sibling.deviceId, "theirs"],
        [device.deviceId, "mine"],
      ]);
      expect(await previews([])).toEqual([]);
      // A device of another account, even when asked for, is never read.
      expect(await previews([device.deviceId, other.deviceId])).toHaveLength(1);
    });

    it("finds a chat only with its own device", async () => {
      const chat = await addChat(device, "a@lid");
      const sibling = await addSibling(device);
      expect(
        (await sut.findChatById(device.accountId, device.deviceId, chat.id))
          ?.jid,
      ).toBe("a@lid");
      expect(
        (await sut.findChat(device.accountId, device.deviceId, "a@lid"))?.id,
      ).toBe(chat.id);
      expect(
        await sut.findChatById(device.accountId, sibling.deviceId, chat.id),
      ).toBeNull();
      expect(
        await sut.findChat(device.accountId, sibling.deviceId, "a@lid"),
      ).toBeNull();
      expect(
        await sut.findChatsById(device.accountId, sibling.deviceId, [chat.id]),
      ).toEqual([]);

      const { id } = await add(chat, "oi", 1);
      expect(
        (await sut.findMessage(device.accountId, device.deviceId, id))?.chatId,
      ).toBe(chat.id);
      expect(
        await sut.findMessage(device.accountId, sibling.deviceId, id),
      ).toBeNull();
    });

    it("finds nothing with the id of another account, even with the right device", async () => {
      const chat = await addPerson(device, "a@lid", {
        phone: "5511999990000",
      });
      const { id } = await add(chat, "oi", 1);
      const [mine, theirs] = [device.accountId, other.accountId];
      const filter = { limit: 50 };

      expect(await sut.findChatById(mine, device.deviceId, chat.id)).not.toBe(
        null,
      );
      expect(
        await sut.listMessages(mine, device.deviceId, filter),
      ).toHaveLength(1);

      expect(await sut.findChat(theirs, device.deviceId, "a@lid")).toBeNull();
      expect(
        await sut.findChatById(theirs, device.deviceId, chat.id),
      ).toBeNull();
      expect(
        await sut.findChatsById(theirs, device.deviceId, [chat.id]),
      ).toEqual([]);
      expect(
        await sut.findChatByPhone(theirs, device.deviceId, "5511999990000"),
      ).toBeNull();
      expect(await sut.listChats(theirs, device.deviceId, filter)).toEqual([]);
      expect(
        await sut.listInbox(theirs, {
          deviceIds: [device.deviceId],
          tab: "all",
          limit: 50,
        }),
      ).toEqual({ chats: [], next: null });
      expect(await sut.findChatPreviews(theirs, [chat.id])).toEqual([]);
      expect(await sut.countUnreadChats(theirs)).toBe(0);
      expect(
        await sut.searchMessages(theirs, { query: "oi:*", limit: 50 }),
      ).toEqual([]);
      expect(await sut.findMessage(theirs, device.deviceId, id)).toBeNull();
      expect(await sut.findMessages(theirs, device.deviceId, [id])).toEqual([]);
      expect(await sut.listMessages(theirs, device.deviceId, filter)).toEqual(
        [],
      );
    });

    it("reads an official chat, which has no jid", async () => {
      const official = await seedOfficialDevice();
      const closes = at(30);
      const chat = await addPersonChat(
        official.deviceId,
        { phone: "5511999990000" },
        { close_window_at: closes },
      );
      const { id } = await add(chat, "oi", 1);

      expect(
        (
          await sut.findChatById(official.accountId, official.deviceId, chat.id)
        )?.toJSON(),
      ).toMatchObject({
        type: "WHATSAPP_OFFICIAL",
        jid: null,
        windowClosesAt: closes.toISOString(),
        unreadCount: 1,
      });
      expect(
        (
          await sut.findMessage(official.accountId, official.deviceId, id)
        )?.toJSON(),
      ).toMatchObject({ chatId: chat.id, chatJid: null });
      await official.remove();
    });

    describe("the copy of the newest message", () => {
      it("has what the list shows, with the content in clear", async () => {
        const chat = await addChat(device, "a@lid");
        expect((await chatRow(chat)).last_message).toBeNull();

        const received = await add(chat, "oi", 1, {
          sender_name: "Ana",
          occurred_at: new Date("2026-01-01T12:00:00.070Z"),
        });
        expect((await chatRow(chat)).last_message).toEqual({
          id: received.id,
          type: "INBOUND",
          contentType: "text",
          senderName: "Ana",
          status: null,
          content: contentOf("oi"),
          occurredAt: "2026-01-01T12:00:00.070Z",
          errorCode: null,
          errorReason: null,
          deletedScope: null,
        });

        const sent = await add(chat, "olá", 1, {
          type: "OUTBOUND",
          status: "SERVER_ACK",
          source: "dashboard",
        });
        await prisma.message.update({
          where: { id: sent.id },
          data: {
            status: "FAILED",
            error_code: 131047,
            error_reason: "window_closed",
            content: contentOf("editada"),
          },
        });
        expect((await chatRow(chat)).last_message).toEqual({
          id: sent.id,
          type: "OUTBOUND",
          contentType: "text",
          senderName: null,
          status: "FAILED",
          content: contentOf("editada"),
          occurredAt: at(1).toISOString(),
          errorCode: 131047,
          errorReason: "window_closed",
          deletedScope: null,
        });
        expect((await previews([device.deviceId]))[0]?.lastMessage).toEqual({
          id: sent.id,
          senderName: null,
          fromMe: true,
          status: "FAILED",
          type: "text",
          content: { text: "editada" },
          sentAt: at(1).toISOString(),
          errorReason: "window_closed",
          deletedScope: null,
        });

        // One that the conversion could not open never breaks the list.
        await prisma.message.update({
          where: { id: sent.id },
          data: { content: "v1.not-converted" },
        });
        expect(
          (await previews([device.deviceId]))[0]?.lastMessage?.content,
        ).toBeNull();
      });

      it("is the newest, whatever the order they are saved in", async () => {
        const chat = await addChat(device, "a@lid");
        expect(await lastText()).toBeUndefined();

        const tie = randomUUID().slice(1);
        await add(chat, "second", 5, { id: `1${tie}` });
        await add(chat, "first", 5, { id: `0${tie}` });
        const late = await add(chat, "late", 1);
        expect(await lastText()).toBe("second");
        // A change in an older one does not bring it to the front.
        await prisma.message.update({
          where: { id: late.id },
          data: { read_at: at(9) },
        });
        expect(await lastText()).toBe("second");

        const [listed] = await sut.listMessages(
          device.accountId,
          device.deviceId,
          {
            chatId: chat.id,
            limit: 1,
          },
        );
        expect(listed?.toJSON().content?.text).toBe("second");
      });

      it("follows a message to another chat", async () => {
        const [from, to] = [
          await addChat(device, "a@lid", 1),
          await addChat(device, "b@lid", 2),
        ];
        const older = await add(from, "older", 1);
        const moved = await add(from, "moved", 2);
        await prisma.message.update({
          where: { id: moved.id },
          data: { chat_id: to.id },
        });
        expect((await chatRow(from)).last_message).toMatchObject({
          id: older.id,
        });
        expect((await chatRow(to)).last_message).toMatchObject({
          id: moved.id,
        });
        expect([await unread(from), await unread(to)]).toEqual([1, 1]);
      });
    });

    it("counts what was received and not read", async () => {
      const chat = await addChat(device, "a@lid");
      const first = await add(chat, "one", 1);
      const second = await add(chat, "two", 2);
      // None of these is something to read.
      await add(chat, "ours", 3, { type: "OUTBOUND", status: "READ" });
      await add(chat, "👍", 4, { content_type: "reaction" });
      await add(chat, "number changed", 5, { content_type: "system" });
      await add(chat, "read on the phone", 6, { read_at: at(6) });
      expect(await unread(chat)).toBe(2);
      expect(
        (
          await sut.findChatById(device.accountId, device.deviceId, chat.id)
        )?.toJSON().unreadCount,
      ).toBe(2);

      const read = (id: string) =>
        prisma.message.update({ where: { id }, data: { read_at: at(9) } });
      await read(first.id);
      await read(first.id);
      expect(await unread(chat)).toBe(1);

      await prisma.message.delete({ where: { id: first.id } });
      expect(await unread(chat)).toBe(1);
      await prisma.message.delete({ where: { id: second.id } });
      expect(await unread(chat)).toBe(0);
    });

    it("reads every unread message of a chat, past any cap, and only its own", async () => {
      const chat = await addChat(device, "1@lid");
      const mine = await addChat(device, "2@lid");
      for (let minute = 0; minute < 120; minute += 1) {
        await add(chat, `m${minute}`, minute % 60);
      }
      await add(chat, "ours", 1, { type: "OUTBOUND" });
      await add(mine, "other chat", 1);
      expect(await unread(chat)).toBe(120);

      const now = new Date();
      expect(
        await sut.markChatRead(device.accountId, device.deviceId, chat.id, now),
      ).toBe(120);
      expect(await unread(chat)).toBe(0);
      expect(await unread(mine)).toBe(1);
      // Another account reads nothing, even with the right device and chat.
      expect(
        await sut.markChatRead(other.accountId, device.deviceId, mine.id, now),
      ).toBe(0);
      expect(await unread(mine)).toBe(1);
      expect(
        await sut.markChatRead(device.accountId, device.deviceId, chat.id, now),
      ).toBe(0);
    });

    it("tells what one mark owes a receipt, the newest first, and nothing read by another path", async () => {
      const chat = await addChat(device, "1@g.us");
      const before = new Date("2026-01-01T00:00:00Z");
      const mark = new Date("2026-01-02T00:00:00Z");
      // Read later by another path (a deletion, another mark): not this job's.
      await add(chat, "read after", 5, {
        wa_message_id: "LATER",
        read_at: new Date("2026-01-03T00:00:00Z"),
      });
      await add(chat, "read before", 1, {
        wa_message_id: "old",
        read_at: before,
      });
      await add(chat, "a", 2, {
        wa_message_id: "A",
        sender_jid: "9@lid",
        read_at: mark,
      });
      await add(chat, "b", 3, {
        wa_message_id: "B",
        sender_jid: "8@lid",
        read_at: mark,
      });
      await add(chat, "ours", 4, { type: "OUTBOUND", read_at: mark });

      expect(await sut.readReceiptTargetInternal(chat.id, mark, 300)).toEqual({
        accountId: device.accountId,
        deviceId: device.deviceId,
        deviceType: "WHATSAPP",
        chatId: chat.id,
        jid: "1@g.us",
        igsid: null,
        windowClosesAt: null,
        messages: [
          { waMessageId: "B", senderJid: "8@lid" },
          { waMessageId: "A", senderJid: "9@lid" },
        ],
      });
      expect(
        await sut.readReceiptTargetInternal(chat.id, new Date(), 300),
      ).toBeNull();
      expect(
        await sut.readReceiptTargetInternal("missing", mark, 300),
      ).toBeNull();
    });

    it("counts every message when several arrive at once", async () => {
      const chat = await addChat(device, "a@lid");
      await Promise.all(
        Array.from({ length: 12 }, (_, minute) => add(chat, "oi", minute)),
      );
      expect(await unread(chat)).toBe(12);
      await prisma.message.updateMany({
        where: { chat_id: chat.id },
        data: { read_at: at(30) },
      });
      expect(await unread(chat)).toBe(0);
    });

    it.each<[string, MessageData, object | null]>([
      ["no error", { status: "READ" }, null],
      [
        "our reason, with what to do about it",
        {
          status: "FAILED",
          error_code: 131047,
          error_reason: "window_closed",
          error_details: "More than 24 hours",
        },
        {
          reason: "window_closed",
          code: 131047,
          details: "More than 24 hours",
          action: metaErrorRule("window_closed").action,
        },
      ],
      [
        "a reason of ours that Meta does not have",
        { status: "FAILED", error_reason: "expired" },
        { reason: "expired", code: null, details: null, action: null },
      ],
      [
        "only Meta's code",
        { status: "FAILED", error_code: 131026 },
        {
          reason: metaErrorReason(131026),
          code: 131026,
          details: null,
          action: metaErrorRule(metaErrorReason(131026)).action ?? null,
        },
      ],
      [
        "a reason that was renamed since",
        { status: "FAILED", error_code: 131047, error_reason: "old_name" },
        {
          reason: "window_closed",
          code: 131047,
          details: null,
          action: metaErrorRule("window_closed").action,
        },
      ],
      [
        "a code nobody knows",
        { status: "FAILED", error_code: 987654 },
        {
          reason: "unknown_error",
          code: 987654,
          details: null,
          action: metaErrorRule("unknown_error").action ?? null,
        },
      ],
    ])("reads %s", async (_case, data, error) => {
      const chat = await addChat(device, "a@lid");
      const { id } = await add(chat, "oi", 1, { type: "OUTBOUND", ...data });
      expect(
        (await sut.findMessage(device.accountId, device.deviceId, id))?.toJSON()
          .error,
      ).toEqual(error);
    });

    it("the database refuses a state that a message cannot have", async () => {
      const chat = await addChat(device, "a@lid");
      for (const data of [
        { status: "READ" },
        { source: "api" },
        { sent_by_user_id: "user-1" },
        { wa_message_id: null },
        { type: "OUTBOUND", status: "READ", error_code: 1 },
        { template_id: "template-1" },
      ] as MessageData[]) {
        await expect(add(chat, "oi", 1, data)).rejects.toThrow();
      }
      expect(await prisma.message.count({ where: { chat_id: chat.id } })).toBe(
        0,
      );
    });

    it("does not stop a device with messages from being deleted", async () => {
      const extra = await seedDevice();
      const chat = await addChat(extra, "a@lid");
      await add(chat, "one", 1);
      await add(chat, "two", 2);
      await extra.remove();
      expect(
        await prisma.chat.count({ where: { device_id: extra.deviceId } }),
      ).toBe(0);
    });

    describe("reactions", () => {
      /** A reaction as every channel stores it: a row of `message` that
       *  names its target by the provider's id. From `me` it is one we sent. */
      const react = (
        chat: PrismaChat,
        target: string,
        reactor: string,
        emoji: string,
        minute: number,
        data: MessageData = {},
      ) =>
        add(chat, "", minute, {
          type: reactor === "me" ? "OUTBOUND" : "INBOUND",
          status: reactor === "me" ? "SERVER_ACK" : null,
          content_type: "reaction",
          content: reactionContent(emoji),
          raw: null,
          target_wa_message_id: target,
          sender_jid: reactor === "me" ? null : reactor,
          sender_name: reactor === "me" ? null : reactor,
          ...data,
        });

      it.each([1, 500])(
        "reads a page with %i changes from one reactor",
        async (count) => {
          const chat = await addChat(device, "a@lid");
          await add(chat, "first", 1, { wa_message_id: "W1" });
          await prisma.message.createMany({
            data: Array.from({ length: count }, (_, n) =>
              messageOf(chat, "", n + 2, {
                content_type: "reaction",
                content: reactionContent(n === count - 1 ? "🔥" : "👍"),
                raw: null,
                target_wa_message_id: "W1",
              }),
            ),
          });
          const read = () =>
            sut.listMessages(device.accountId, device.deviceId, {
              chatId: chat.id,
              limit: 50,
            });
          const page = await read();
          expect(page).toHaveLength(1);
          expect(page[0]?.toJSON().reactions.map((r) => r.emoji)).toEqual([
            "🔥",
          ]);
        },
      );

      it("the row of a reaction is never shown as a message: only on its target", async () => {
        const chat = await addChat(device, "a@lid");
        const target = await add(chat, "oi", 1, { wa_message_id: "W1" });
        const carrier = await react(chat, "W1", "me", "👍", 2);
        const read = (id: string) =>
          sut.findMessage(device.accountId, device.deviceId, id);

        const page = await sut.listMessages(device.accountId, device.deviceId, {
          chatId: chat.id,
          limit: 10,
        });
        expect(page.map(({ id }) => id)).toEqual([target.id]);
        expect(page[0]?.toJSON().reactions).toMatchObject([
          { emoji: "👍", fromMe: true },
        ]);
        expect(await read(carrier.id)).toBeNull();
        expect(await read(target.id)).not.toBeNull();
        // Nor in the chat's line, nor as an answer.
        expect(await chatRow(chat)).toMatchObject({
          last_message: { id: target.id },
          waiting_since: at(1),
        });
      });

      it.each(["PENDING", "SENDING", "FAILED", "UNCERTAIN"] as const)(
        "one of ours that is %s is not shown: the channel did not take it",
        async (status) => {
          const chat = await addChat(device, "a@lid");
          await add(chat, "oi", 1, { wa_message_id: "W1" });
          await react(chat, "W1", "me", "👍", 2);
          await react(chat, "W1", "me", "🔥", 3, {
            status,
            error_reason: status === "FAILED" ? "x" : null,
          });
          const [message] = await sut.listMessages(
            device.accountId,
            device.deviceId,
            { chatId: chat.id, limit: 10 },
          );
          expect(message?.toJSON().reactions.map(({ emoji }) => emoji)).toEqual(
            ["👍"],
          );
        },
      );

      it("in a chat of one person, each side has one: the newest, and none once removed", async () => {
        const chat = await addChat(device, "a@lid");
        await add(chat, "first", 1, { wa_message_id: "W1" });
        await add(chat, "second", 2, { wa_message_id: "W2" });
        await react(chat, "W1", "a@lid", "❤️", 3);
        await react(chat, "W1", "a@lid", "🔥", 4);
        await react(chat, "W1", "me", "👍", 5);
        await react(chat, "W2", "a@lid", "😂", 6);
        await react(chat, "W2", "a@lid", "", 7);

        const page = await sut.listMessages(device.accountId, device.deviceId, {
          chatId: chat.id,
          limit: 10,
        });
        expect(
          page.map((message) => [
            message.toJSON().content?.text,
            message.toJSON().reactions.map(({ emoji }) => emoji),
          ]),
        ).toEqual([
          ["second", []],
          ["first", ["🔥", "👍"]],
        ]);
      });

      it("two that happened in the same second: the last to arrive is the one shown", async () => {
        const chat = await addChat(device, "a@lid");
        await add(chat, "oi", 1, { wa_message_id: "W1" });
        await react(chat, "W1", "a@lid", "❤️", 3);
        await react(chat, "W1", "a@lid", "🔥", 3);
        const [message] = await sut.listMessages(
          device.accountId,
          device.deviceId,
          { chatId: chat.id, limit: 10 },
        );
        expect(message?.toJSON().reactions.map(({ emoji }) => emoji)).toEqual([
          "🔥",
        ]);
      });

      const addCarrier = (chat: PrismaChat, minute: number, text = "") =>
        add(chat, text, minute, {
          type: "OUTBOUND",
          status: "SERVER_ACK",
          content_type: "reaction",
          ...(text === "" && { content: "{}" }),
        });

      it("a carrier changing its status leaves the chat's line as it was", async () => {
        const chat = await addChat(device, "a@lid");
        const target = await add(chat, "oi", 1);
        const carrier = await addCarrier(chat, 2);
        const before = (await chatRow(chat)).last_message;
        expect(before).toMatchObject({ id: target.id });

        for (const status of ["DELIVERY_ACK", "READ", "FAILED"] as const) {
          await prisma.message.update({
            where: { id: carrier.id },
            data: { status, error_reason: status === "FAILED" ? "x" : null },
          });
        }

        expect((await chatRow(chat)).last_message).toEqual(before);
      });

      it.each([
        ["goes to another chat", "move"],
        ["is deleted", "delete"],
      ] as const)(
        "when the newest %s, a carrier never takes its place",
        async (_name, how) => {
          const [chat, elsewhere] = [
            await addChat(device, "a@lid", 1),
            await addChat(device, "b@lid", 1),
          ];
          const older = await add(chat, "older", 1);
          await addCarrier(chat, 2);
          const newest = await add(chat, "newest", 3);
          expect((await chatRow(chat)).last_message).toMatchObject({
            id: newest.id,
          });

          if (how === "move") {
            await prisma.message.update({
              where: { id: newest.id },
              data: { chat_id: elsewhere.id },
            });
          } else {
            await prisma.message.delete({ where: { id: newest.id } });
          }

          expect((await chatRow(chat)).last_message).toMatchObject({
            id: older.id,
          });
        },
      );

      it("a chat with only a carrier left has no line", async () => {
        const chat = await addChat(device, "a@lid", 1);
        await addCarrier(chat, 1);
        const only = await add(chat, "only", 2);
        await prisma.message.delete({ where: { id: only.id } });
        expect((await chatRow(chat)).last_message).toBeNull();
      });

      it("a search never finds a carrier, whatever it holds", async () => {
        const chat = await addChat(device, "a@lid", 1);
        const shown = await add(chat, "orçamento", 1);
        await addCarrier(chat, 2, "orçamento");
        const found = await sut.searchMessages(device.accountId, {
          query: "orcamento:*",
          limit: 50,
        });
        expect(found.map(({ id }) => id)).toEqual([shown.id]);
      });

      it("a carrier cannot be deleted for me: it would show as a message", async () => {
        const chat = await addChat(device, "a@lid", 1);
        const carrier = await addCarrier(chat, 1);
        expect(
          await sut.deleteForMe(
            device.accountId,
            device.deviceId,
            carrier.id,
            at(5),
          ),
        ).toBe("missing");
        expect(
          await prisma.message.findUniqueOrThrow({ where: { id: carrier.id } }),
        ).toMatchObject({ content_type: "reaction", deleted_at: null });
      });

      it.each(["reaction", "revoke"] as const)(
        "a %s of ours, queued or sent, is in no list, no line and no count",
        async (contentType) => {
          const chat = await addChat(device, "a@lid", 1);
          const target = await add(chat, "oi", 1);
          const carriers = [];
          for (const status of ["PENDING", "SERVER_ACK", "FAILED"] as const) {
            carriers.push(
              await add(chat, "", 2, {
                type: "OUTBOUND",
                status,
                source: "api",
                content_type: contentType,
                content: "{}",
                raw: null,
                outgoing: "{}",
                wa_message_id: null,
                sender_jid: null,
                idempotency_key: randomUUID(),
                request_hash: "h",
              }),
            );
          }

          const page = await sut.listMessages(
            device.accountId,
            device.deviceId,
            { chatId: chat.id, limit: 10 },
          );
          expect(page.map(({ id }) => id)).toEqual([target.id]);
          for (const { id } of carriers) {
            expect(
              await sut.findMessage(device.accountId, device.deviceId, id),
            ).toBeNull();
          }
          // The chat's line, its place, its count and its wait stay the
          // target's.
          expect(await chatRow(chat)).toMatchObject({
            last_message: { id: target.id },
            last_message_at: at(1),
            unread_count: 1,
            waiting_since: at(1),
          });
          expect(await previews([device.deviceId])).toMatchObject([
            { id: chat.id, unreadCount: 1, lastMessage: { id: target.id } },
          ]);
          expect(
            await sut.searchMessages(device.accountId, {
              query: "oi:*",
              limit: 50,
            }),
          ).toMatchObject([{ id: target.id }]);
        },
      );

      it("come with the message they react to, oldest first, in one page", async () => {
        // A group: each member has their own.
        const chat = await prisma.chat.create({
          data: {
            account_id: device.accountId,
            device_id: device.deviceId,
            jid: "1-2@g.us",
            is_group: true,
            last_message_at: at(0),
          },
        });
        const elsewhere = await addChat(device, "b@lid");
        // Before the message is stored: it is found by the provider's id.
        await react(chat, "W1", "ana@lid", "❤️", 3);
        await react(chat, "W1", "me", "👍", 2);
        await react(elsewhere, "W1", "b@lid", "😂", 4);
        await react(chat, "W2", "ana@lid", "🔥", 5);
        // One without an emoji removed it: never shown.
        await react(chat, "W2", "bia@lid", "👍", 5);
        await react(chat, "W2", "bia@lid", "", 6);
        await add(chat, "first", 1, { wa_message_id: "W1" });
        await add(chat, "second", 2, { wa_message_id: "W2" });
        await add(chat, "none", 3);
        await add(elsewhere, "other chat", 1, { wa_message_id: "W1" });

        const page = (
          await sut.listMessages(device.accountId, device.deviceId, {
            chatId: chat.id,
            limit: 10,
          })
        ).map((message) => message.toJSON());
        expect(
          page.map(({ content, reactions }) => [content?.text, reactions]),
        ).toEqual([
          ["none", []],
          [
            "second",
            [
              {
                emoji: "🔥",
                fromMe: false,
                senderName: "ana@lid",
                reactedAt: at(5).toISOString(),
              },
            ],
          ],
          [
            "first",
            [
              {
                emoji: "👍",
                fromMe: true,
                senderName: null,
                reactedAt: at(2).toISOString(),
              },
              {
                emoji: "❤️",
                fromMe: false,
                senderName: "ana@lid",
                reactedAt: at(3).toISOString(),
              },
            ],
          ],
        ]);
        const [other] = await sut.findMessages(
          device.accountId,
          device.deviceId,
          [
            (
              await prisma.message.findFirstOrThrow({
                where: { chat_id: elsewhere.id, content_type: "text" },
              })
            ).id,
          ],
        );
        expect(other?.toJSON().reactions.map(({ emoji }) => emoji)).toEqual([
          "😂",
        ]);
      });
    });

    it("pages through a conversation without skipping or repeating", async () => {
      const chat = await addChat(device, "a@lid");
      const tie = randomUUID().slice(1);
      for (const digit of ["0", "1", "2"]) {
        await add(chat, digit, 1, { id: `${digit}${tie}` });
      }
      await add(chat, "oldest", 0);
      await add(await addChat(device, "b@lid"), "another chat", 1);

      const texts: (string | undefined)[] = [];
      let before: { sentAt: Date; id: string } | undefined;
      for (let page = 0; page < 5; page += 1) {
        const [message] = await sut.listMessages(
          device.accountId,
          device.deviceId,
          {
            chatId: chat.id,
            before,
            limit: 1,
          },
        );
        if (!message) break;
        texts.push(message.toJSON().content?.text);
        before = message;
      }
      expect(texts).toEqual(["2", "1", "0", "oldest"]);
      expect(
        await sut.listMessages(device.accountId, device.deviceId, {
          limit: 50,
        }),
      ).toHaveLength(5);
    });

    it("combines the reply and window filters, including targeted live reads", async () => {
      const official = await seedOfficialDevice();
      try {
        const open = await addPersonChat(
          official.deviceId,
          { phone: "5511999990000" },
          {
            last_message_at: at(3),
            close_window_at: new Date(Date.now() + 60_000),
          },
        );
        const closed = await addPersonChat(
          official.deviceId,
          { phone: "5511999990001" },
          {
            last_message_at: at(2),
            close_window_at: new Date(Date.now() - 60_000),
          },
        );
        const never = await addPersonChat(
          official.deviceId,
          { phone: "5511999990002" },
          {
            last_message_at: at(1),
          },
        );
        await add(open, "oi", 1, { read_at: at(2) });
        await add(closed, "olá", 2, { type: "OUTBOUND" });
        await add(never, "aviso", 1, { content_type: "system" });
        const find = async (
          window: "open" | "closed",
          reply?: "waiting" | "sent",
          chatIds?: string[],
        ) =>
          (
            await sut.listInbox(official.accountId, {
              tab: "all",
              window,
              reply,
              chatIds,
              limit: 50,
            })
          ).chats.map((chat) => chat.id);
        expect(await find("open", "waiting")).toEqual([open.id]);
        expect(await find("closed")).toEqual([closed.id, never.id]);
        expect(await find("closed", "sent")).toEqual([closed.id]);
        await add(open, "resposta", 2, { type: "OUTBOUND" });
        expect(await find("open", "sent", [open.id, closed.id])).toEqual([
          open.id,
        ]);
        await add(open, "outra", 3);
        expect(await find("open", "sent")).toEqual([]);
        expect(await find("open", "waiting")).toEqual([open.id]);
        await addChat(device, "qr@lid");
        expect(
          (
            await sut.listInbox(device.accountId, {
              tab: "all",
              window: "closed",
              limit: 50,
            })
          ).chats,
        ).toEqual([]);
      } finally {
        await official.remove();
      }
    });

    it("the inbox has a tab for each state, and goes page by page", async () => {
      const unread = await addChat(device, "unread@lid", 5);
      await add(unread, "oi", 5);
      const answered = await addChat(device, "answered@lid", 4);
      await add(answered, "oi", 3, { read_at: at(3) });
      await add(answered, "olá, já respondo", 4, { type: "OUTBOUND" });
      const group = await prisma.chat.create({
        data: {
          account_id: device.accountId,
          device_id: device.deviceId,
          jid: "1@g.us",
          is_group: true,
          last_message_at: at(2),
        },
      });
      await add(group, "bom dia", 2, { read_at: at(2) });
      const comments = await addChat(device, "fan@lid", 1);
      await add(comments, "lindo!", 1, {
        wa_message_id: `comment:${randomUUID()}`,
        content_type: "comment",
      });
      // No activity at all: not in the inbox.
      await addWhatsAppChat(device, "silent@lid");

      const tab = async (name: "all" | "unread" | "waiting" | "groups") =>
        (
          await sut.listInbox(device.accountId, { tab: name, limit: 50 })
        ).chats.map((preview) => preview.toJSON().jid);
      expect(await tab("all")).toEqual([
        "unread@lid",
        "answered@lid",
        "1@g.us",
        "fan@lid",
      ]);
      expect(await tab("unread")).toEqual(["unread@lid", "fan@lid"]);
      // The group's message is read, but nobody answered it.
      expect(await tab("waiting")).toEqual(["unread@lid", "1@g.us"]);
      expect(await tab("groups")).toEqual(["1@g.us"]);
      expect(await sut.countUnreadChats(device.accountId)).toBe(2);

      // The date of the last message, both ends included, with a tab.
      const inRange = async (name: "all" | "waiting", from?: Date, to?: Date) =>
        (
          await sut.listInbox(device.accountId, {
            tab: name,
            from,
            to,
            limit: 50,
          })
        ).chats.map((preview) => preview.toJSON().jid);
      expect(await inRange("all", at(2), at(4))).toEqual([
        "answered@lid",
        "1@g.us",
      ]);
      expect(await inRange("waiting", at(2))).toEqual(["unread@lid", "1@g.us"]);
      expect(await inRange("all", undefined, at(1))).toEqual(["fan@lid"]);

      const {
        chats: [first],
        next,
      } = await sut.listInbox(device.accountId, { tab: "all", limit: 1 });
      expect(first?.toJSON().waitingSince).toBe(at(5).toISOString());
      expect(next).toEqual({ at: first!.lastMessageAt, id: first!.id });
      const rest = await sut.listInbox(device.accountId, {
        tab: "all",
        after: next!,
        limit: 50,
      });
      expect(rest.next).toBeNull();
      expect(rest.chats.map((preview) => preview.toJSON().jid)).toEqual([
        "answered@lid",
        "1@g.us",
        "fan@lid",
      ]);

      // The chats a live event names, read again on the tab they are on.
      const named = async (name: "all" | "unread") =>
        (
          await sut.listInbox(device.accountId, {
            tab: name,
            chatIds: [unread.id, answered.id],
            limit: 50,
          })
        ).chats.map((preview) => preview.toJSON().jid);
      expect(await named("all")).toEqual(["unread@lid", "answered@lid"]);
      expect(await named("unread")).toEqual(["unread@lid"]);
    });

    it("a chat with no message is in no list, and is found by its id", async () => {
      const said = await addChat(device, "said@lid", 1);
      // "Nova conversa": nothing was said yet.
      const empty = await addWhatsAppChat(device, "new@lid");
      const jids = async (filter: { chatIds?: string[] }) =>
        (
          await sut.listInbox(device.accountId, {
            tab: "all",
            limit: 50,
            ...filter,
          })
        ).chats.map((preview) => preview.toJSON());
      expect((await jids({})).map(({ jid }) => jid)).toEqual(["said@lid"]);
      const [found, ...rest] = await jids({ chatIds: [empty.id] });
      expect(rest).toEqual([]);
      expect(found).toMatchObject({
        id: empty.id,
        lastMessage: null,
        lastMessageAt: null,
      });
      const both = await sut.listInbox(device.accountId, {
        tab: "all",
        chatIds: [said.id, empty.id],
        limit: 2,
      });
      expect(both.chats.map(({ id }) => id).sort()).toEqual(
        [said.id, empty.id].sort(),
      );
      expect(both.next).toBeNull();
    });

    it("an answer ends the wait, and a later message starts another", async () => {
      const chat = await addChat(device, "a@lid", 3);
      await add(chat, "oi", 1);
      await add(chat, "tem alguém?", 2);
      expect((await chatRow(chat)).waiting_since).toEqual(at(1));
      await add(chat, "sim!", 3, { type: "OUTBOUND" });
      expect((await chatRow(chat)).waiting_since).toBeNull();
      // A message saved late, older than the answer, does not reopen it.
      await add(chat, "atrasada", 2);
      expect((await chatRow(chat)).waiting_since).toBeNull();
      await add(chat, "obrigado", 4);
      expect((await chatRow(chat)).waiting_since).toEqual(at(4));
      // A reaction is no answer.
      await add(chat, "👍", 5, { type: "OUTBOUND", content_type: "reaction" });
      expect((await chatRow(chat)).waiting_since).toEqual(at(4));
    });

    it("an answer saved late, between two messages, leaves the wait at the second", async () => {
      const chat = await addChat(device, "a@lid", 6);
      await add(chat, "oi", 1);
      await add(chat, "alô?", 6);
      expect((await chatRow(chat)).waiting_since).toEqual(at(1));

      await add(chat, "respondi do celular", 4, { type: "OUTBOUND" });

      expect((await chatRow(chat)).waiting_since).toEqual(at(6));
      expect((await chatRow(chat)).answered_at).toEqual(at(4));
    });

    it("the chat that keeps the messages of a merge also keeps the wait", async () => {
      const kept = await addChat(device, "kept@lid", 1);
      const gone = await addChat(device, "gone@lid", 2);
      await add(kept, "nossa resposta", 1, { type: "OUTBOUND" });
      await add(gone, "oi, sou eu de outro número", 2);
      expect((await chatRow(kept)).waiting_since).toBeNull();

      await prisma.$transaction(async (tx) => {
        await tx.message.updateMany({
          where: { chat_id: gone.id },
          data: { chat_id: kept.id },
        });
        await mergeChatActivity(tx, gone.id, kept.id);
      });

      expect((await chatRow(kept)).waiting_since).toEqual(at(2));
    });

    it("finds a chat by a piece of its contact's name without accents, or its number", async () => {
      const ana = await addPerson(device, "ana@lid", {
        name: "João da Conceição",
        phone: "5511988887777",
        minute: 1,
      });
      await addChat(device, "b@lid", 2);
      const found = async (search: string) =>
        (
          await sut.listInbox(device.accountId, {
            tab: "all",
            search,
            limit: 50,
          })
        ).chats.map((preview) => preview.id);
      expect(await found("joao da conc")).toEqual([ana.id]);
      expect(await found("CONCEIÇÃO")).toEqual([ana.id]);
      expect(await found("+55 (11) 98888")).toEqual([ana.id]);
      expect(await found("50%")).toEqual([]);
      // A name with a number in it is no phone: "Apto 12" does not bring
      // every chat whose number has a 12.
      const apto = await addPerson(device, "apto@lid", {
        name: "Apto 12",
        minute: 3,
      });
      const twelve = await addPerson(device, "twelve@lid", {
        phone: "5512991234567",
        minute: 4,
      });
      expect(await found("apto 12")).toEqual([apto.id]);
      expect(await found("(12) 9912")).toEqual([twelve.id]);
      expect(await found("88887")).toEqual([ana.id]);
    });

    it("finds a chat by what the contact has: a new name, its e-mail, its own phone; a group by its name", async () => {
      const ana = await addPerson(device, "ana@lid", {
        name: "Ana",
        minute: 1,
      });
      await prisma.contact.update({
        where: { id: ana.contact_id! },
        data: { name: "Ana Paula", email: "ana.paula@x.com" },
      });
      const group = await prisma.chat.create({
        data: {
          account_id: device.accountId,
          device_id: device.deviceId,
          jid: "1203@g.us",
          is_group: true,
          name: "Família Souza",
          last_message_at: at(2),
        },
      });
      const found = async (search: string, deviceIds?: string[]) =>
        (
          await sut.listInbox(device.accountId, {
            tab: "all",
            search,
            deviceIds,
            limit: 50,
          })
        ).chats.map((preview) => preview.id);

      expect(await found("paula")).toEqual([ana.id]);
      expect(await found("ana.paula@x")).toEqual([ana.id]);
      expect(await found("familia")).toEqual([group.id]);
      // Fewer than three characters look for groups only: with no trigram,
      // every contact of the account would match.
      expect(await found("pa")).toEqual([]);
      expect(await found("fa")).toEqual([group.id]);
      expect(await found("pau")).toEqual([ana.id]);
      // The old name the channel gave is the contact's no more.
      expect(await found("ana paula")).toEqual([ana.id]);
      // The phone a user typed on the contact.
      const phone = await prisma.phone.create({
        data: {
          account_id: device.accountId,
          owner_type: "CONTACT",
          e164: "+5548991023381",
          country_code: "55",
          national_number: "48991023381",
        },
      });
      await prisma.contact.update({
        where: { id: ana.contact_id! },
        data: { phone_id: phone.id },
      });
      expect(await found("48 99102")).toEqual([ana.id]);
      // Scoped by device and by account.
      const sibling = await addSibling(device);
      expect(await found("paula", [sibling.deviceId])).toEqual([]);
      const theirs = await addPerson(other, "ana@lid", { name: "Ana Paula" });
      expect(await found("paula")).not.toContain(theirs.id);
      expect(
        (
          await sut.listChats(device.accountId, device.deviceId, {
            search: "paula",
            limit: 50,
          })
        ).map((chat) => chat.id),
      ).toEqual([ana.id]);
    });

    it("tells who a chat is with from its contact; a group from the chat", async () => {
      const ana = await addPerson(device, "ana@lid", {
        name: "Ana",
        phone: "5511988887777",
        minute: 1,
      });
      await prisma.contact.update({
        where: { id: ana.contact_id! },
        data: { name: "Ana Paula", avatar_key: "avatars/ana.jpg" },
      });
      // A person chat has no name or photo of its own: the CHECK refuses one.
      await expect(
        prisma.chat.update({
          where: { id: ana.id },
          data: { name: "Old", avatar_key: "avatars/old.jpg" },
        }),
      ).rejects.toThrow(/chat_group_only_chk/);
      const chat = await sut.findChatById(
        device.accountId,
        device.deviceId,
        ana.id,
      );
      expect(chat?.toJSON()).toMatchObject({
        contactId: ana.contact_id,
        name: "Ana Paula",
        phone: "5511988887777",
      });
      const [preview] = await sut.findChatPreviews(device.accountId, [ana.id]);
      expect(preview?.toJSON()).toMatchObject({ name: "Ana Paula" });

      const group = await prisma.chat.create({
        data: {
          account_id: device.accountId,
          device_id: device.deviceId,
          jid: "1203@g.us",
          is_group: true,
          name: "Família",
        },
      });
      expect(
        (
          await sut.findChatById(device.accountId, device.deviceId, group.id)
        )?.toJSON(),
      ).toMatchObject({ contactId: null, name: "Família", phone: null });
    });

    it("finds messages by their words, newest first, and not the deleted ones", async () => {
      const chat = await addChat(device, "a@lid", 4);
      const old = await add(chat, "segue o Orçamento revisado", 1);
      const recent = await add(chat, "o orçamento chegou?", 2);
      await add(chat, "bom dia", 3);
      const gone = await add(chat, "orçamento antigo", 4);
      await prisma.message.update({
        where: { id: gone.id },
        data: {
          content: "{}",
          deleted_at: at(5),
          deleted_scope: "EVERYONE",
        },
      });
      await prisma.message.create({
        data: messageOf(await addChat(other, "a@lid", 1), "orçamento", 1),
      });
      const search = async (
        query: string,
        before?: { sentAt: Date; id: string },
      ) =>
        (
          await sut.searchMessages(device.accountId, {
            query,
            before,
            limit: 50,
          })
        ).map((message) => message.id);
      expect(await search("orcamento:*")).toEqual([recent.id, old.id]);
      expect(await search("orc:* & revis:*")).toEqual([old.id]);
      expect(
        await search("orcamento:*", {
          sentAt: recent.occurred_at,
          id: recent.id,
        }),
      ).toEqual([old.id]);
      expect(
        await sut.searchMessages(device.accountId, {
          query: "orcamento:*",
          deviceIds: [other.deviceId],
          limit: 50,
        }),
      ).toEqual([]);
    });

    it("pages after a position, oldest of the newer first, newest first in the page", async () => {
      const chat = await addChat(device, "a@lid", 4);
      const one = await add(chat, "1", 1);
      const two = await add(chat, "2", 2);
      const three = await add(chat, "3", 3);
      const page = await sut.listMessages(device.accountId, device.deviceId, {
        chatId: chat.id,
        after: { sentAt: one.occurred_at, id: one.id },
        limit: 1,
      });
      expect(page.map((message) => message.id)).toEqual([two.id]);
      const both = await sut.listMessages(device.accountId, device.deviceId, {
        chatId: chat.id,
        after: { sentAt: one.occurred_at, id: one.id },
        limit: 5,
      });
      expect(both.map((message) => message.id)).toEqual([three.id, two.id]);
    });

    describe("a deleted chat (F5)", () => {
      const NOW = new Date("2026-12-03T12:00:00.000Z");

      it("leaves the inbox, every tab, the search and the summary", async () => {
        const kept = await addChat(device, "kept@lid", 1);
        const gone = await addChat(device, "gone@lid", 2);
        await add(kept, "oi kept", 1);
        await add(gone, "oi gone", 2);

        expect(
          await sut.deleteChat(device.accountId, gone.id, NOW, SYSTEM_ORIGIN),
        ).toBe(true);

        expect((await previews([device.deviceId])).map(({ id }) => id)).toEqual(
          [kept.id],
        );
        expect(
          (await previews([device.deviceId], "gone")).map(({ id }) => id),
        ).toEqual([]);
        for (const tab of ["unread", "waiting"] as const) {
          const page = await sut.listInbox(device.accountId, {
            tab,
            limit: 50,
          });
          expect(page.chats.map((chat) => chat.id)).toEqual([kept.id]);
        }
        expect(await sut.countUnreadChats(device.accountId)).toBe(1);
        expect(await sut.findChatPreviews(device.accountId, [gone.id])).toEqual(
          [],
        );
        const found = await sut.searchMessages(device.accountId, {
          query: "oi:*",
          limit: 50,
        });
        expect(found.map((message) => message.chatId)).toEqual([kept.id]);
        expect(
          (
            await sut.listChats(device.accountId, device.deviceId, {
              limit: 50,
            })
          ).map((chat) => chat.id),
        ).toEqual([kept.id]);
      });

      it("keeps its messages, and no lookup finds it but the events'", async () => {
        const gone = await addPerson(device, "gone@lid", {
          phone: "5511988887777",
          minute: 1,
        });
        const message = await add(gone, "oi", 1);

        await sut.deleteChat(device.accountId, gone.id, NOW, SYSTEM_ORIGIN);

        expect(
          await sut.findChat(device.accountId, device.deviceId, "gone@lid"),
        ).toBeNull();
        // Its messages are gone for the user (media, reactions, deletes by
        // id), and only the webhooks still read them.
        expect(
          await sut.findMessage(device.accountId, device.deviceId, message.id),
        ).toBeNull();
        expect(
          await sut.findMessagesForRelay(device.accountId, device.deviceId, [
            message.id,
          ]),
        ).toHaveLength(1);
        expect(
          await sut.findChatById(device.accountId, device.deviceId, gone.id),
        ).toBeNull();
        expect(
          await sut.findChatByPhone(
            device.accountId,
            device.deviceId,
            "5511988887777",
          ),
        ).toBeNull();
        // The webhooks of what happened before still say whose it was.
        expect(
          await sut.findChatsById(device.accountId, device.deviceId, [gone.id]),
        ).toHaveLength(1);
        expect(
          await prisma.message.count({ where: { chat_id: gone.id } }),
        ).toBe(1);
      });

      it("is idempotent, and never deletes a chat of another account", async () => {
        const gone = await addChat(device, "gone@lid", 1);
        await sut.deleteChat(device.accountId, gone.id, NOW, SYSTEM_ORIGIN);
        expect(
          await sut.deleteChat(
            device.accountId,
            gone.id,
            new Date(),
            SYSTEM_ORIGIN,
          ),
        ).toBe(true);
        expect((await chatRow(gone)).deleted_at).toEqual(NOW);

        const theirs = await addChat(other, "a@lid", 1);
        expect(
          await sut.deleteChat(device.accountId, theirs.id, NOW, SYSTEM_ORIGIN),
        ).toBe(false);
        expect((await chatRow(theirs)).deleted_at).toBeNull();
      });

      // Deleting is final (the user's decision, Etapa 4b): the writers drop
      // what comes for it, and the database refuses a message written to it
      // anyway (`message_live_chat`: a delete that won the race).
      it.each(["INBOUND", "OUTBOUND"] as const)(
        "never comes back: a %s message written to it is refused",
        async (type) => {
          const chat = await addChat(device, "back@lid", 1);
          await add(chat, "old", 1);
          await sut.deleteChat(device.accountId, chat.id, NOW, SYSTEM_ORIGIN);

          await expect(
            add(
              chat,
              "new",
              5,
              type === "OUTBOUND"
                ? { type, status: "SERVER_ACK", source: "phone" }
                : {},
            ),
          ).rejects.toThrow(/message for a deleted chat/);

          expect((await chatRow(chat)).deleted_at).toEqual(NOW);
          expect(await previews([device.deviceId])).toEqual([]);
        },
      );

      it("reads its inbound messages and ends the wait", async () => {
        const chat = await addChat(device, "back@lid", 1);
        await add(chat, "oi", 1);
        await add(chat, "alguém?", 2);
        expect(await chatRow(chat)).toMatchObject({
          unread_count: 2,
          waiting_since: at(1),
        });

        await sut.deleteChat(device.accountId, chat.id, NOW, SYSTEM_ORIGIN);

        expect(await chatRow(chat)).toMatchObject({
          unread_count: 0,
          waiting_since: null,
        });
        expect(
          await prisma.message.count({
            where: { chat_id: chat.id, read_at: NOW },
          }),
        ).toBe(2);
      });

      it("a message newer than the request wins: the chat stays, unread", async () => {
        // Its writer moves the chat up with the message, in one transaction.
        const chat = await addChat(device, "race@lid", 5);
        await add(chat, "chegou agora", 5);

        expect(
          await sut.deleteChat(device.accountId, chat.id, at(3), SYSTEM_ORIGIN),
        ).toBe(true);

        expect(await chatRow(chat)).toMatchObject({
          deleted_at: null,
          unread_count: 1,
          waiting_since: at(5),
        });
      });

      it("does not come back for a reaction: it is refused", async () => {
        const chat = await addChat(device, "back@lid", 1);
        await sut.deleteChat(device.accountId, chat.id, NOW, SYSTEM_ORIGIN);
        // One that the person sent.
        await expect(
          add(chat, "", 5, {
            content_type: "reaction",
            content: reactionContent("👍"),
            target_wa_message_id: "x",
          }),
        ).rejects.toThrow(/message for a deleted chat/);
        expect((await chatRow(chat)).deleted_at).toEqual(NOW);
        // Nor for one that we send.
        await expect(
          add(chat, "", 6, {
            type: "OUTBOUND",
            status: "SERVER_ACK",
            content_type: "reaction",
            content: reactionContent("👍"),
            target_wa_message_id: "x",
          }),
        ).rejects.toThrow(/message for a deleted chat/);
        expect((await chatRow(chat)).deleted_at).toEqual(NOW);
      });
    });

    describe("what a send leaves behind", () => {
      const OLD = new Date(Date.UTC(2000, 0, 1));
      const send = (
        chat: PrismaChat,
        status: NonNullable<MessageData["status"]>,
        data: MessageData = {},
      ) =>
        add(chat, "oi", 1, {
          type: "OUTBOUND",
          status,
          source: "api",
          raw: null,
          outgoing: '{"type":"text"}',
          wa_message_id: null,
          sender_jid: null,
          idempotency_key: randomUUID(),
          request_hash: "h",
          created_at: OLD,
          ...data,
        });
      const row = (id: string) =>
        prisma.message.findUniqueOrThrow({ where: { id } });

      describe("clearRawInternal", () => {
        const BEFORE = new Date(Date.UTC(2000, 0, 2));

        it("empties what a settled old send sent, and keeps what may still leave", async () => {
          const chat = await addChat(device, "a@lid", 1);
          const outgoingOf = async (id: string) => (await row(id)).outgoing;
          const settled = await Promise.all(
            (["SERVER_ACK", "DELIVERY_ACK", "READ", "FAILED"] as const).map(
              (status) => send(chat, status),
            ),
          );
          const waiting = await Promise.all(
            (["PENDING", "SENDING", "UNCERTAIN"] as const).map((status) =>
              send(chat, status),
            ),
          );
          const recent = await send(chat, "READ", { created_at: BEFORE });

          expect(await sut.clearRawInternal(BEFORE)).toBeGreaterThanOrEqual(
            settled.length,
          );

          for (const { id } of settled) expect(await outgoingOf(id)).toBeNull();
          for (const { id } of [...waiting, recent]) {
            expect(await outgoingOf(id)).toBe('{"type":"text"}');
          }
          // Nothing else of the message goes with it.
          expect(await row(settled[0]!.id)).toMatchObject({
            status: "SERVER_ACK",
            content: contentOf("oi"),
            idempotency_key: expect.any(String),
            request_hash: "h",
          });
        });
      });
    });
  },
);
