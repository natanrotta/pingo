import { randomUUID } from "node:crypto";
import type { AssigneeFilter } from "@pingo/shared-types";
import { recordChatActivity } from "@core/database/chat-activity";
import { prisma } from "@core/database/prisma/prisma-client";
import type { chat as PrismaChat, Prisma } from "@generated/prisma/client";
import { noTestDatabase, seedDevice, type SeededDevice } from "@test/database";
import { addWhatsAppChat } from "@test/chats";
import { PrismaConversationsRepository } from "./prisma-conversations.repository";

type MessageData = Partial<Prisma.messageUncheckedCreateInput>;

describe.skipIf(noTestDatabase)(
  "PrismaConversationsRepository reports (Postgres)",
  () => {
    const sut = new PrismaConversationsRepository();
    let device: SeededDevice;
    let other: SeededDevice;

    const at = (minute: number, day = 10) =>
      new Date(Date.UTC(2026, 0, day, 12, minute));
    const period = { from: at(0), to: at(60) };

    /** A stored message and what it changes in its chat, as every writer. */
    const said = (
      chat: PrismaChat,
      occurredAt: Date,
      type: "INBOUND" | "OUTBOUND" = "INBOUND",
      data: MessageData = {},
    ) =>
      prisma.$transaction(async (tx) => {
        const message = await tx.message.create({
          data: {
            account_id: chat.account_id,
            device_id: chat.device_id,
            chat_id: chat.id,
            type,
            content_type: "text",
            content: JSON.stringify({ text: "oi" }),
            wa_message_id: randomUUID(),
            occurred_at: occurredAt,
            ...data,
          },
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
    const chatOf = (seeded: SeededDevice, jid: string) =>
      addWhatsAppChat(seeded, jid, { last_message_at: at(0) });

    beforeEach(async () => {
      [device, other] = await Promise.all([seedDevice(), seedDevice()]);
    });
    afterEach(() => Promise.all([device.remove(), other.remove()]));

    describe("responseTimes", () => {
      it("measures each wait to our next message, per device and in total", async () => {
        const ana = await chatOf(device, "1@lid");
        const bia = await chatOf(device, "2@lid");
        await said(ana, at(0));
        await said(ana, at(5));
        await said(ana, at(10), "OUTBOUND");
        await said(ana, at(12), "OUTBOUND");
        await said(ana, at(20));
        await said(ana, at(22), "OUTBOUND");
        await said(bia, at(30));

        expect(await sut.responseTimes(device.accountId, period)).toEqual({
          total: {
            answered: 2,
            waiting: 1,
            averageSeconds: 360,
            medianSeconds: 360,
          },
          byDevice: [
            {
              deviceId: device.deviceId,
              answered: 2,
              waiting: 1,
              averageSeconds: 360,
              medianSeconds: 360,
            },
          ],
        });
      });

      it("leaves out groups, deleted chats, reactions, notices, failed sends and other accounts", async () => {
        const ana = await chatOf(device, "1@lid");
        const group = await chatOf(device, "team@g.us");
        const gone = await chatOf(device, "3@lid");
        const theirs = await chatOf(other, "4@lid");
        await said(group, at(1));
        await said(gone, at(1));
        // Deleted after its message: the database refuses one for a deleted chat.
        await prisma.chat.update({
          where: { id: gone.id },
          data: { deleted_at: at(50) },
        });
        await said(theirs, at(1));
        await said(ana, at(1));
        await said(ana, at(2), "OUTBOUND", { content_type: "reaction" });
        await said(ana, at(3), "INBOUND", { content_type: "system" });
        await said(ana, at(4), "OUTBOUND", { status: "FAILED" });
        await said(ana, at(9), "OUTBOUND", { status: "DELIVERY_ACK" });
        // After the period: no wait of it.
        await said(ana, at(61));

        const { total } = await sut.responseTimes(device.accountId, period);

        expect(total).toEqual({
          answered: 1,
          waiting: 0,
          averageSeconds: 480,
          medianSeconds: 480,
        });
      });

      it("answers an empty period, and reads one device of the account only", async () => {
        const theirs = await chatOf(other, "4@lid");
        await said(theirs, at(1));

        const empty = {
          total: {
            answered: 0,
            waiting: 0,
            averageSeconds: null,
            medianSeconds: null,
          },
          byDevice: [],
        };
        expect(await sut.responseTimes(device.accountId, period)).toEqual(
          empty,
        );
        // Another account's device id reads nothing.
        expect(
          await sut.responseTimes(device.accountId, {
            ...period,
            deviceId: other.deviceId,
          }),
        ).toEqual(empty);
      });
    });

    describe("listUnanswered", () => {
      const filter = { includeGroups: false, limit: 10 };

      it("lists who waits, the longest wait first, with the total", async () => {
        const ana = await chatOf(device, "1@lid");
        const bia = await chatOf(device, "2@lid");
        const caio = await chatOf(device, "3@lid");
        const group = await chatOf(device, "team@g.us");
        const theirs = await chatOf(other, "4@lid");
        await said(ana, at(20));
        await said(bia, at(10));
        await said(caio, at(5));
        await said(caio, at(6), "OUTBOUND");
        await said(group, at(1));
        await said(theirs, at(1));

        const all = await sut.listUnanswered(device.accountId, filter);
        expect(all.total).toBe(2);
        expect(all.chats.map(({ id }) => id)).toEqual([bia.id, ana.id]);
        expect(all.chats[0]?.toJSON().waitingSince).toBe(at(10).toISOString());

        const first = await sut.listUnanswered(device.accountId, {
          ...filter,
          limit: 1,
        });
        expect(first.total).toBe(2);
        expect(first.chats.map(({ id }) => id)).toEqual([bia.id]);

        const withGroups = await sut.listUnanswered(device.accountId, {
          ...filter,
          includeGroups: true,
        });
        expect(withGroups.chats.map(({ id }) => id)).toEqual([
          group.id,
          bia.id,
          ana.id,
        ]);

        const since = await sut.listUnanswered(device.accountId, {
          ...filter,
          since: { from: at(15), to: at(25) },
        });
        expect(since.chats.map(({ id }) => id)).toEqual([ana.id]);

        expect(
          await sut.listUnanswered(device.accountId, {
            ...filter,
            deviceId: other.deviceId,
          }),
        ).toEqual({ total: 0, chats: [] });

        const agent = await prisma.agent.create({
          data: {
            account_id: device.accountId,
            key: "sdr",
            name: "SDR",
            color: 0,
            source: "DASHBOARD",
          },
        });
        await prisma.chat.update({
          where: { id: ana.id },
          data: { assignee_agent_id: agent.id },
        });
        const of = async (assignee: AssigneeFilter) =>
          (
            await sut.listUnanswered(device.accountId, { ...filter, assignee })
          ).chats.map(({ id }) => id);
        expect(await of({ agentId: agent.id })).toEqual([ana.id]);
        expect(await of("none")).toEqual([bia.id]);
        expect(await of("user")).toEqual([]);
      });
    });

    describe("dailyActivity", () => {
      it("counts chats and messages per device and day of the time zone", async () => {
        const ana = await chatOf(device, "1@lid");
        const bia = await chatOf(device, "2@lid");
        const theirs = await chatOf(other, "4@lid");
        const utc = (iso: string) => new Date(iso);
        // 02:30 UTC of the 11th is still the 10th in São Paulo.
        await said(ana, utc("2026-01-10T15:00:00Z"));
        await said(ana, utc("2026-01-11T02:30:00Z"), "OUTBOUND");
        await said(bia, utc("2026-01-10T16:00:00Z"));
        await said(bia, utc("2026-01-11T12:00:00Z"), "OUTBOUND");
        await said(bia, utc("2026-01-11T12:01:00Z"), "OUTBOUND", {
          status: "FAILED",
        });
        await said(bia, utc("2026-01-11T12:02:00Z"), "INBOUND", {
          content_type: "reaction",
        });
        await said(ana, utc("2026-01-10T02:59:00Z"));
        await said(ana, utc("2026-01-12T03:00:00Z"));
        await said(theirs, utc("2026-01-10T15:00:00Z"));

        const query = {
          from: utc("2026-01-10T03:00:00Z"),
          to: utc("2026-01-12T03:00:00Z"),
        };
        expect(
          await sut.dailyActivity(device.accountId, {
            ...query,
            timeZone: "America/Sao_Paulo",
          }),
        ).toEqual([
          {
            deviceId: device.deviceId,
            day: "2026-01-10",
            chats: 2,
            inbound: 2,
            outbound: 1,
          },
          {
            deviceId: device.deviceId,
            day: "2026-01-11",
            chats: 1,
            inbound: 0,
            outbound: 1,
          },
        ]);
        expect(
          (
            await sut.dailyActivity(device.accountId, {
              ...query,
              timeZone: "UTC",
            })
          ).map(({ day, chats }) => [day, chats]),
        ).toEqual([
          ["2026-01-10", 2],
          ["2026-01-11", 2],
        ]);
        expect(
          await sut.dailyActivity(device.accountId, {
            ...query,
            timeZone: "UTC",
            deviceId: other.deviceId,
          }),
        ).toEqual([]);
      });
    });
  },
);
