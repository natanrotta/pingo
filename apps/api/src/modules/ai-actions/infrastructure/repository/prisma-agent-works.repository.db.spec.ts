import { randomUUID } from "node:crypto";
import type { AccountEventType, PlatformFeature } from "@pingo/shared-types";
import { gatherAgentWork } from "@core/database/gather-agent-work";
import { prisma } from "@core/database/prisma/prisma-client";
import type { AgentWorkFilter } from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import type { WorkSubject } from "@modules/ai-actions/domain/value-object/agent-dispatch";
import { addWhatsAppChat } from "@test/chats";
import { noTestDatabase, seedDevice, type SeededDevice } from "@test/database";
import { PrismaAgentWorksRepository } from "./prisma-agent-works.repository";

const LONG_AGO = new Date("2026-01-01T00:00:00Z");
const message = {
  eventId: "e",
  type: "agent.work",
} as unknown as Parameters<PrismaAgentWorksRepository["send"]>[2];

describe.skipIf(noTestDatabase)("the works of an agent (Postgres)", () => {
  const dispatch = async (id: string) =>
    (await prisma.agent_work.findUniqueOrThrow({ where: { id } })).dispatch_id;
  const works = new PrismaAgentWorksRepository();
  let device: SeededDevice;
  let queue: { accountId: string; agentId: string };

  const addAgent = async (url: string | null = null) =>
    (
      await prisma.agent.create({
        data: {
          account_id: device.accountId,
          key: randomUUID(),
          name: "SDR",
          color: 1,
          source: "MCP",
          response_webhook_url: url,
        },
      })
    ).id;
  const addEvent = async (type: AccountEventType, payload: object) =>
    (
      await prisma.account_event.create({
        data: {
          id: randomUUID(),
          account_id: device.accountId,
          type,
          payload,
          source: "dashboard",
          occurred_at: new Date(),
        },
      })
    ).id;
  const gather = async (
    subject: WorkSubject,
    {
      agentId = queue.agentId,
      dueAt = LONG_AGO,
      events = 1,
      type = "deal.won" as AccountEventType,
      payload = {},
    } = {},
  ) => {
    const eventIds: string[] = [];
    for (let i = 0; i < events; i++) {
      eventIds.push(await addEvent(type, payload));
    }
    await prisma.$transaction((tx) =>
      gatherAgentWork(tx, device.accountId, [
        {
          agentId,
          subjectType: subject.type,
          subjectId: subject.id,
          eventIds,
          eventTypes: [type],
          dueAt,
          gatherUntil: dueAt,
        },
      ]),
    );
    return prisma.agent_work.findFirstOrThrow({
      where: { agent_id: agentId, subject_id: subject.id },
      orderBy: { created_at: "desc" },
    });
  };
  const deal = (): WorkSubject => ({ type: "deal", id: randomUUID() });
  const dueNow = async () => (await works.state(queue, new Date()))!.due[0]!;

  beforeEach(async () => {
    device = await seedDevice();
    queue = { accountId: device.accountId, agentId: await addAgent() };
  });
  afterEach(() => device.remove());

  it("a work is given only as it was read, so no event is left behind", async () => {
    const subject = deal();
    await gather(subject);
    const read = await dueNow();
    await gather(subject);
    expect(await works.send(queue, read, message)).toBe(false);
    expect(await works.take(queue, read, new Date())).toBe(false);
    const now = await dueNow();
    expect(now).toMatchObject({ id: read.id, eventCount: 2 });
    expect(await works.eventIds(queue, now.id)).toHaveLength(2);
    expect(await works.send(queue, now, message)).toBe(true);
  });

  it("two works of a subject are never out together", async () => {
    const subject = deal();
    await gather(subject);
    expect(await works.send(queue, await dueNow(), message)).toBe(true);
    await gather(subject);
    const second = await dueNow();
    expect(await works.send(queue, second, message)).toBe(false);
    expect(await works.take(queue, second, new Date())).toBe(false);
  });

  it("is another account's, or another agent's, to nobody else", async () => {
    const work = await gather(deal());
    const other = await addAgent();
    const read = await dueNow();
    for (const stranger of [
      { ...queue, accountId: randomUUID() },
      { ...queue, agentId: other },
    ]) {
      expect(await works.findById(stranger, work.id)).toBeNull();
      expect((await works.list(stranger, { limit: 5 })).items).toEqual([]);
      expect(await works.eventIds(stranger, work.id)).toEqual([]);
      expect(await works.send(stranger, read, message)).toBe(false);
      expect(await works.take(stranger, read, new Date())).toBe(false);
      expect(await works.finish(stranger, work.id, null)).toBe(false);
      expect(await works.resend(stranger, work.id)).toBe(false);
      await works.discard(stranger, "paused");
    }
    expect((await dueNow()).id).toBe(work.id);
  });

  it("brings what the agent did about it, in the order it did", async () => {
    const work = await gather(deal());
    for (const [index, title] of ["Criar negócio", "Avisar"].entries()) {
      await prisma.ai_action.create({
        data: {
          account_id: device.accountId,
          agent_id: queue.agentId,
          kind: "create_deal",
          mode: "DIRECT",
          status: "EXECUTED",
          title,
          code: "AB23",
          work_id: work.id,
          created_at: new Date(Date.UTC(2026, 11, 1, 10, index)),
        },
      });
    }
    const did = [
      { title: "Criar negócio", status: "executed" },
      { title: "Avisar", status: "executed" },
    ];
    const [listed] = (await works.list(queue, { limit: 5 })).items;
    expect(listed?.toJSON().actions).toMatchObject(did);
    const found = await works.findById(queue, work.id);
    expect(found?.toJSON().actions).toMatchObject(did);
    const [first] = (await works.executions(queue, work.id, 1))!;
    expect(first).toMatchObject(did[0]!);
    const rest = await works.executions(queue, work.id, 1, {
      at: new Date(first!.createdAt),
      id: first!.id,
    });
    expect(rest).toMatchObject([did[1]]);
    expect(
      await works.executions({ ...queue, agentId: randomUUID() }, work.id, 1),
    ).toBeNull();
  });

  it("pages the newest first, open or ended, by the names of now", async () => {
    const chat = await addWhatsAppChat(device, `${randomUUID()}@lid`, {
      name: "Bia",
    });
    const { contact_id: contactId } = chat;
    const first = await gather(
      { type: "contact", id: contactId! },
      { events: 7 },
    );
    const second = await gather({ type: "chat", id: chat.id });
    const third = await gather(deal());
    await works.take(queue, await dueNow(), new Date());
    const read = async (filter: AgentWorkFilter) => {
      const page = await works.list(queue, filter);
      return { ...page, items: page.items.map((work) => work.toJSON()) };
    };
    const page = await read({ limit: 2 });
    expect(page.hasMore).toBe(true);
    expect(page.items.map(({ id }) => id)).toEqual([third.id, second.id]);
    const last = page.items.at(-1)!;
    const rest = await read({
      limit: 2,
      cursor: { createdAt: new Date(last.createdAt), id: last.id },
    });
    expect(rest).toMatchObject({
      hasMore: false,
      items: [{ id: first.id, eventCount: 7, subject: { label: "Bia" } }],
    });
    expect(rest.items[0]!.events).toHaveLength(5);
    expect(page.items.map(({ subject }) => subject.label)).toEqual([
      null,
      "Bia",
    ]);
    expect(await works.count(queue)).toEqual({ waiting: 2, withAgent: 1 });

    await works.discard(queue, "paused");
    expect((await read({ limit: 5, open: true })).items).toHaveLength(1);
    expect((await read({ limit: 5, open: false })).items).toHaveLength(2);
  });

  it("resends what stopped, with its events, and nothing else", async () => {
    const { id } = await gather(deal());
    expect(await works.resend(queue, id)).toBe(false);
    await works.discard(queue, "paused");
    expect(await works.resend(queue, id)).toBe(true);
    expect(await dueNow()).toMatchObject({ id, isClosed: true });
    expect(await works.eventIds(queue, id)).toHaveLength(1);
    // What happens from now on is another work.
    const row = await prisma.agent_work.findUniqueOrThrow({ where: { id } });
    const more = await gather({ type: "deal", id: row.subject_id });
    expect(more.id).not.toBe(id);
  });

  it("finishing a work that is being sent takes it out of the line", async () => {
    const { id } = await gather(deal());
    await works.send(queue, await dueNow(), message);
    const lines = () =>
      prisma.webhook_delivery.count({ where: { agent_id: queue.agentId } });
    expect(await lines()).toBe(1);
    expect(await works.finish(queue, id, "Feito")).toBe(true);
    expect(await lines()).toBe(0);
    expect(
      await works.settle(queue, id, { state: "done" }, 1, {
        cycle: 1,
        dispatchId: await dispatch(id),
        max: 20,
        gone: false,
      }),
    ).toBe(false);
  });

  it("applies a pause once and fences stale settlements", async () => {
    const { id } = await gather(deal());
    await works.send(queue, await dueNow(), message);
    const fail = async (cycle: number) =>
      works.settle(queue, id, { state: "failed", error: "http_error" }, 1, {
        cycle,
        dispatchId: await dispatch(id),
        gone: true,
        max: 20,
      });
    expect(
      await works.settle(queue, id, { state: "queued" }, 1, {
        cycle: 1,
        dispatchId: randomUUID(),
        gone: false,
        max: 20,
      }),
    ).toBe(false);
    expect(await fail(2)).toBe(false);
    expect(await Promise.all([fail(1), fail(1)])).toEqual(
      expect.arrayContaining(["gone", false]),
    );
    expect(
      await prisma.agent.findUnique({ where: { id: queue.agentId } }),
    ).toMatchObject({ dead_in_a_row: 1, queue_pause_reason: "gone" });
  });
  it("a done work takes the summary it does not have, once", async () => {
    const { id } = await gather(deal());
    await works.send(queue, await dueNow(), message);
    expect(
      await works.settle(queue, id, { state: "done" }, 1, {
        cycle: 1,
        dispatchId: await dispatch(id),
        max: 20,
        gone: false,
      }),
    ).toBe(true);
    const summary = async () =>
      (await works.findById(queue, id))!.toJSON().summary;
    expect((await works.findById(queue, id))!.toJSON()).toMatchObject({
      via: "webhook",
      confirmedAt: null,
    });
    expect(await works.finish(queue, id, null)).toBe(true);
    const confirmed = (await works.findById(queue, id))!.toJSON().confirmedAt;
    expect(confirmed).toBeTruthy();
    expect(await works.finish(queue, id, null)).toBe(false);
    expect(await works.finish(queue, id, "Respondi")).toBe(true);
    expect(await works.finish(queue, id, "De novo")).toBe(false);
    expect(await summary()).toBe("Respondi");
  });

  it("keeps the acknowledgement policy of the dispatch across a settings change", async () => {
    const { id } = await gather(deal());
    const where = { id: queue.agentId };
    await prisma.agent.update({ where, data: { confirms_done: true } });
    await works.send(queue, await dueNow(), { ...message, eventId: id });
    await prisma.agent.update({ where, data: { confirms_done: false } });
    expect(
      await works.settle(queue, id, { state: "done" }, 1, {
        cycle: 1,
        dispatchId: await dispatch(id),
        max: 20,
        gone: false,
      }),
    ).toBe(true);
    expect((await works.findById(queue, id))!.toJSON()).toMatchObject({
      status: "delivered",
      requiresConfirmation: true,
      confirmedAt: null,
      finishedAt: null,
    });
    await works.finish(queue, id, null);
    expect(
      (await works.findById(queue, id))!.toJSON().confirmedAt,
    ).toBeTruthy();
  });

  it("finishing while it is settled ends it, whichever comes first", async () => {
    for (let round = 0; round < 5; round++) {
      const { id } = await gather(deal());
      await works.send(queue, await dueNow(), message);
      const [finished] = await Promise.all([
        works.finish(queue, id, "Feito"),
        works.settle(
          queue,
          id,
          { state: "delivered", expiresAt: new Date(Date.now() + 60_000) },
          1,
          { cycle: 1, dispatchId: await dispatch(id), max: 20, gone: false },
        ),
      ]);
      expect(finished).toBe(true);
      expect((await works.findById(queue, id))!.toJSON()).toMatchObject({
        status: "done",
        summary: "Feito",
      });
    }
  });

  it("does not finish what the agent was not given", async () => {
    const { id } = await gather(deal());
    expect(await works.finish(queue, id, null)).toBe(false);
    await works.discard(queue, "paused");
    await works.resend(queue, id);
    expect(await works.finish(queue, id, null)).toBe(false);
  });

  it("names nothing that was deleted, and shows a reader only its works", async () => {
    const chat = await addWhatsAppChat(device, `${randomUUID()}@lid`, {
      name: "Bia",
    });
    const channel = { channel: "WHATSAPP" };
    await gather(
      { type: "contact", id: chat.contact_id! },
      { type: "contact.updated" },
    );
    await gather(
      { type: "chat", id: chat.id },
      { type: "chat.assigned", payload: channel },
    );
    await works.addAnswer(queue, "action-1");
    const seen = async (modules?: PlatformFeature[], open?: boolean) => {
      const page = async (cursor?: AgentWorkFilter["cursor"]) => {
        const { items, hasMore } = await works.list(queue, {
          limit: 1,
          ...(modules && { modules }),
          ...(open !== undefined && { open }),
          ...(cursor && { cursor }),
        });
        const rows: unknown[][] = [];
        for (const work of items) {
          const { id, subject, events, createdAt } = work.toJSON();
          rows.push([subject.type, subject.label, events.length]);
          if (hasMore)
            rows.push(...(await page({ createdAt: new Date(createdAt), id })));
        }
        return rows;
      };
      return page();
    };
    const all = [
      ["action", null, 0],
      ["chat", "Bia", 1],
      ["contact", "Bia", 1],
    ];
    expect(await seen()).toEqual(all);
    expect(await seen(["CONTACTS", "INBOX", "WHATSAPP_QR"], true)).toEqual(all);
    expect(await seen(["CONTACTS", "INBOX", "WHATSAPP_QR"], false)).toEqual([]);
    expect(await seen(["CONTACTS"])).toEqual([all[0], all[2]]);
    expect(await seen(["INBOX", "INSTAGRAM"])).toEqual([all[0]]);
    await prisma.contact.update({
      where: { id: chat.contact_id! },
      data: { deleted_at: new Date() },
    });
    expect((await seen()).map(([, label]) => label)).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("the chats that wait are a work of their device, for who reads its channel", async () => {
    await gather(
      { type: "device", id: device.deviceId },
      { type: "chats.waiting", payload: { channel: "WHATSAPP" } },
    );
    const { name } = await prisma.device.findUniqueOrThrow({
      where: { id: device.deviceId },
    });
    const seen = async (modules: PlatformFeature[]) =>
      (await works.list(queue, { limit: 5, modules })).items.map(
        (work) => work.toJSON().subject,
      );
    expect(await seen(["INBOX", "WHATSAPP_QR"])).toEqual([
      { type: "device", id: device.deviceId, label: name },
    ]);
    expect(await seen(["INBOX", "INSTAGRAM"])).toEqual([]);
    expect(await seen(["CONTACTS", "WHATSAPP_QR"])).toEqual([]);
  });

  it.each(["discard", "discardStale"] as const)(
    "chats an agent will not hear of any more are told again (%s)",
    async (how) => {
      const at = new Date();
      const add = (agentId: string | null) =>
        addWhatsAppChat(device, `${randomUUID()}@lid`, {
          assignee_agent_id: agentId,
          announced_at: at,
        });
      const mine = await add(queue.agentId);
      const others = [await add(null), await add(await addAgent())];
      await gather(
        { type: "device", id: device.deviceId },
        { type: "chats.waiting", dueAt: at },
      );
      if (how === "discard") await works.discard(queue, "paused");
      else {
        await prisma.agent.update({
          where: { id: queue.agentId },
          data: { active: false },
        });
        await works.discardStale(at);
      }
      const told = await prisma.chat.findMany({
        where: { id: { in: [mine, ...others].map(({ id }) => id) } },
        select: { id: true, announced_at: true },
      });
      expect(
        told.filter((chat) => !chat.announced_at).map(({ id }) => id),
      ).toEqual([mine.id]);
    },
  );

  it("keeps the type of every event, each once, past those it links", async () => {
    const subject = deal();
    await gather(subject, { type: "deal.assigned" });
    await gather(subject, { type: "deal.updated", events: 60 });
    await gather(subject, { type: "deal.assigned" });
    await gather(subject, { type: "deal.won" });
    expect(await dueNow()).toMatchObject({
      eventCount: 63,
      eventTypes: ["deal.assigned", "deal.updated", "deal.won"],
    });
  });

  it("expiring one work leaves another delivery of the same subject intact", async () => {
    const subject = deal();
    const current = await gather(subject, { dueAt: new Date() });
    await works.send(queue, await dueNow(), {
      ...message,
      eventId: current.id,
    });
    const waiting = await gather(subject);
    await works.discardStale(new Date());
    expect((await works.findById(queue, waiting.id))?.state).toBe("discarded");
    const where = { agent_id: queue.agentId, event_id: current.id };
    expect(await prisma.webhook_delivery.count({ where })).toBe(1);
    await works.discardStale(new Date(Date.now() + 8 * 86400000));
    expect(await prisma.webhook_delivery.count({ where })).toBe(0);
  });

  it("puts away what nobody will take, and says why", async () => {
    const now = new Date();
    const off = await addAgent();
    const paused = await addAgent();
    await gather(deal(), { agentId: off, dueAt: now });
    await gather(deal(), { agentId: paused, dueAt: now });
    await gather(deal());
    const recent = await gather(deal(), { dueAt: now });
    await prisma.agent.update({ where: { id: off }, data: { active: false } });
    await prisma.agent.update({
      where: { id: paused },
      data: { queue_paused_at: now, queue_pause_reason: "manual" },
    });
    await works.discardStale(now);
    const ended = await prisma.agent_work.findMany({
      where: { account_id: device.accountId, status: "discarded" },
      select: { agent_id: true, error: true },
    });
    expect(
      ended.map(({ agent_id, error }) => [agent_id, error]).sort(),
    ).toEqual(
      [
        [off, "agent_off"],
        [paused, "paused"],
        [queue.agentId, "too_old"],
      ].sort(),
    );
    expect((await dueNow()).id).toBe(recent.id);
  });

  it("finds the queues that have something due and a URL to send it to", async () => {
    const withUrl = await addAgent("https://agent.example.com/hook");
    await gather(deal());
    await gather(deal(), { agentId: withUrl });
    await gather(deal(), { agentId: withUrl });
    const found = (await works.withWork(new Date(), 10_000)).filter(
      ({ accountId }) => accountId === device.accountId,
    );
    expect(found).toEqual([{ ...queue, agentId: withUrl }]);
  });
});
