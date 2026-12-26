import {
  AGENT_EVENT_TYPES,
  type AgentReachDTO,
  type MessageEventType,
  PLATFORM_FEATURES,
} from "@pingo/shared-types";
import type { AccountEventRecord } from "@modules/activity/domain/value-object/event-message";
import type { AgentProps } from "@modules/ai-actions/domain/entity/agent.entity";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import type {
  ContactHolder,
  GatheredWork,
  IAccountEventRelayRepository,
} from "@modules/webhooks/domain/repository/account-event-relay-repository.interface";
import { BATCH_QUIET_MS } from "@modules/webhooks/domain/value-object/event-batch";
import { mockAudience } from "@modules/webhooks/test/mock-account-webhooks.repository";
import { mockAppConfig } from "@test/mocks";
import { AgentGatherer } from "./agent-gatherer";

const ACCOUNT = "account-1";
const NOW = new Date("2026-12-25T12:00:00Z");
const after = (ms: number) => new Date(NOW.getTime() + ms);
const everything = Object.fromEntries(
  AGENT_EVENT_TYPES.map((type) => [type, true]),
);
const agentRef = (id: string) => ({
  type: "agent" as const,
  id,
  key: id,
  name: id,
  color: 0,
});
const unassigned = (
  only: Partial<Omit<AgentReachDTO, "unassigned">> = {},
): AgentReachDTO => ({
  unassigned: true,
  pipelineIds: [],
  deviceIds: [],
  ...only,
});
const holder = (data: Partial<ContactHolder>): ContactHolder => ({
  contactId: "c1",
  agentId: null,
  isFree: false,
  pipelineId: null,
  deviceId: null,
  ...data,
});

let written = 0;
const event = (
  type: AccountEventRecord["type"],
  subject: Partial<AccountEventRecord["subject"]> = {},
  data: Partial<AccountEventRecord> = {},
): AccountEventRecord => ({
  id: `e${++written}`,
  seq: null,
  type,
  actor: null,
  source: "dashboard",
  subject: {
    contactId: null,
    dealId: type.startsWith("deal.") ? "d1" : null,
    pipelineId: type.startsWith("deal.") ? "p1" : null,
    chatId: null,
    campaignId: null,
    assignee: null,
    aiActionId: null,
    batchId: null,
    ...subject,
  },
  payload: {},
  occurredAt: NOW,
  ...data,
});

/** Agents that hear everything, unless it is told otherwise. */
const setup = (...props: Partial<AgentProps>[]) => {
  const agents = new InMemoryAgentsRepository();
  for (const each of props) {
    agents.seed({ accountId: ACCOUNT, hears: everything, ...each });
  }
  const audience = mockAudience();
  const sut = new AgentGatherer(
    agents,
    audience as unknown as IAccountEventRelayRepository,
    mockAppConfig(),
  );
  const gather = (
    events: AccountEventRecord[],
    modules: Parameters<AgentGatherer["gather"]>[2] = PLATFORM_FEATURES,
  ) => sut.gather(ACCOUNT, events, modules, NOW);
  return { gather, audience };
};
const heard = (works: GatheredWork[]) =>
  works.map(({ agentId, subject, eventIds }) => [
    agentId,
    `${subject.type}:${subject.id}`,
    eventIds.length,
  ]);

describe("AgentGatherer", () => {
  it("what happens to one subject is one work, and each subject its own", async () => {
    const { gather } = setup({ id: "g1" });
    const mine = { assignee: agentRef("g1") };
    const works = await gather([
      event("deal.updated", mine),
      event("deal.stage_moved", mine),
      event("deal.won", mine),
      event("deal.won", { ...mine, dealId: "d2" }),
    ]);
    expect(heard(works)).toEqual([
      ["g1", "deal:d1", 3],
      ["g1", "deal:d2", 1],
    ]);
    expect(works[0]).toMatchObject({
      dueAt: after(15_000),
      gatherUntil: after(60_000),
    });
  });

  it("caps the first quiet period at the configured maximum wait", async () => {
    const agents = new InMemoryAgentsRepository();
    agents.seed({ id: "g1", hears: everything });
    const sut = new AgentGatherer(
      agents,
      mockAudience() as unknown as IAccountEventRelayRepository,
      mockAppConfig({
        AGENT_QUEUE_QUIET_MS: 30000,
        AGENT_QUEUE_MAX_WAIT_MS: 10000,
      }),
    );
    const [work] = await sut.gather(
      ACCOUNT,
      [event("deal.won", { assignee: agentRef("g1") })],
      PLATFORM_FEATURES,
      NOW,
    );
    expect(work).toMatchObject({
      dueAt: after(10000),
      gatherUntil: after(10000),
    });
  });

  it("a lead goes at once to who the webhook gives it, with its deal in one work", async () => {
    const { gather } = setup({ id: "g1" }, { id: "g2" });
    const mine = { dealId: "d1", contactId: "c1", assignee: agentRef("g1") };
    const works = await gather([
      event("deal.created", mine),
      event("deal.assigned", mine),
      event("lead.received", mine),
      // Its webhook makes only the contact.
      event("lead.received", { contactId: "c2", assignee: agentRef("g2") }),
    ]);
    expect(heard(works)).toEqual([
      ["g1", "deal:d1", 3],
      ["g2", "contact:c2", 1],
    ]);
    for (const work of works) expect(work.dueAt).toEqual(after(2000));
  });

  it("a lead with nobody, or a stalled deal, wakes who looks after its pipeline", async () => {
    const { gather } = setup(
      { id: "g1", reach: unassigned({ pipelineIds: ["p1"] }) },
      { id: "g2", reach: unassigned({ pipelineIds: ["p2"] }) },
      { id: "g3" },
    );
    const works = await gather([
      event("lead.received", { contactId: "c1", pipelineId: "p1" }),
      event("deal.stalled"),
      event("deal.stalled", { dealId: "d2", assignee: agentRef("g3") }),
    ]);
    expect(heard(works)).toEqual([
      ["g1", "contact:c1", 1],
      ["g1", "deal:d1", 1],
      ["g3", "deal:d2", 1],
    ]);
  });

  it("chats that wait are a work of their device, at once, only for who has them", async () => {
    const { gather } = setup(
      { id: "g1" },
      { id: "g2", reach: unassigned() },
      { id: "g3", hears: {} },
    );
    const waiting = (id: string, deviceId: string) =>
      event(
        "chats.waiting",
        { contactId: null, dealId: null, assignee: agentRef(id) },
        { actor: null, payload: { deviceId } } as Partial<AccountEventRecord>,
      );
    const works = await gather([
      waiting("g1", "dev-1"),
      waiting("g1", "dev-2"),
      waiting("g3", "dev-1"),
    ]);
    expect(heard(works)).toEqual([
      ["g1", "device:dev-1", 1],
      ["g1", "device:dev-2", 1],
    ]);
    expect(works[0]!.dueAt).toEqual(after(2000));
  });

  it("an agent never hears of what it did itself", async () => {
    const { gather } = setup({ id: "g1" });
    const mine = { assignee: agentRef("g1") };
    const by = (id: string) => ({ actor: { type: "agent" as const, id } });
    const works = await gather([
      event("deal.won", mine, by("g1") as Partial<AccountEventRecord>),
      event("deal.lost", mine, by("g2") as Partial<AccountEventRecord>),
    ]);
    expect(heard(works)).toEqual([["g1", "deal:d1", 1]]);
  });

  it("a deal passed on wakes at once who got it, and who lost it", async () => {
    const { gather } = setup({ id: "g1" }, { id: "g2" }, { id: "g3" });
    const works = await gather([
      event(
        "deal.assigned",
        { assignee: agentRef("g2") },
        {
          payload: {
            to: agentRef("g2"),
            from: agentRef("g1"),
            taken: false,
          },
        },
      ),
    ]);
    expect(works.map(({ agentId }) => agentId).sort()).toEqual(["g1", "g2"]);
    expect(works[0]).toMatchObject({
      dueAt: after(2000),
      gatherUntil: after(2000),
    });
  });

  it("an urgent event brings the rest of its subject with it", async () => {
    const { gather } = setup({ id: "g1" });
    const mine = { assignee: agentRef("g1") };
    const [work] = await gather([
      event("deal.updated", mine),
      event("deal.assigned", mine, {
        payload: { to: agentRef("g1"), from: null, taken: false },
      }),
      event("deal.tagged", mine),
    ]);
    expect(work).toMatchObject({ dueAt: after(2000) });
    expect(work!.eventIds).toHaveLength(3);
    expect(new Set(work!.eventTypes).size).toBe(work!.eventTypes.length);
  });

  it("a mass operation is one work, whatever it touched", async () => {
    const { gather } = setup({ id: "g1" });
    const works = await gather(
      ["d1", "d2", "d3"].map((dealId) =>
        event("deal.assigned", {
          dealId,
          batchId: "b1",
          assignee: agentRef("g1"),
        }),
      ),
    );
    expect(heard(works)).toEqual([["g1", "batch:b1", 3]]);
    expect(works[0]).toMatchObject({
      dueAt: after(BATCH_QUIET_MS),
      gatherUntil: null,
    });
  });

  it("gathers only what the agent chose, since it listens", async () => {
    const { gather } = setup(
      { id: "g1", hears: { "deal.won": true } },
      { id: "late", hearsSince: after(1) },
      { id: "off", active: false },
      { id: "paused", queuePaused: { at: NOW, reason: "manual" } },
    );
    const works = await gather(
      ["g1", "late", "off", "paused"].flatMap((id) => [
        event("deal.won", { assignee: agentRef(id), dealId: id }),
        event("deal.lost", { assignee: agentRef(id), dealId: id }),
      ]),
    );
    expect(heard(works)).toEqual([["g1", "deal:g1", 1]]);
  });

  it("gathers nothing with the module of the agents, or of the MCP, off", async () => {
    const { gather, audience } = setup({ id: "g1" });
    const events = [event("deal.won", { assignee: agentRef("g1") })];
    for (const off of ["AI_ACTIONS", "MCP"]) {
      const on = PLATFORM_FEATURES.filter((key) => key !== off);
      expect(await gather(events, on)).toEqual([]);
    }
    expect(audience.holdersOf).not.toHaveBeenCalled();
  });

  it("the answer to a request is not gathered: it is told once it ran", async () => {
    const { gather, audience } = setup({ id: "g1" });
    audience.askersOf.mockResolvedValue(new Map([["a1", "g1"]]));
    const mine = { aiActionId: "a1", chatId: "h1", assignee: agentRef("g1") };
    expect(await gather([event("action.decided", mine)])).toEqual([]);
  });

  it("a refusal that takes the work is told by the refusal alone", async () => {
    const taken = (type: "chat.assigned" | "deal.assigned", by = "user") =>
      event(
        type,
        { aiActionId: "a1", ...(type === "chat.assigned" && { chatId: "h1" }) },
        {
          actor:
            by === "user"
              ? { type: "user", id: "u1", name: "Ana" }
              : agentRef(by),
          payload: { from: agentRef("g1"), to: null },
        } as Partial<AccountEventRecord>,
      );
    const both = [taken("chat.assigned"), taken("deal.assigned")];
    const { gather, audience } = setup({ id: "g1" });
    audience.askersOf.mockResolvedValue(new Map([["a1", "g1"]]));
    expect(await gather(both)).toEqual([]);
    expect(audience.askersOf).toHaveBeenCalledWith(ACCOUNT, ["a1"]);
    // What another agent does with its yes is news.
    expect(heard(await gather([taken("deal.assigned", "g2")]))).toEqual([
      ["g1", "deal:d1", 1],
    ]);

    // One that does not hear of its answers hears of this.
    const deaf = setup({
      id: "g1",
      hears: { ...everything, "action.decided": false },
    });
    deaf.audience.askersOf.mockResolvedValue(new Map([["a1", "g1"]]));
    expect(heard(await deaf.gather(both))).toEqual([
      ["g1", "chat:h1", 1],
      ["g1", "deal:d1", 1],
    ]);
  });

  it("a handoff nobody took wakes who opened it, unless it closed it itself", async () => {
    const { gather, audience } = setup({ id: "g1" }, { id: "g2" });
    audience.askersOf.mockResolvedValue(new Map([["a1", "g1"]]));
    const closed = (data: Partial<AccountEventRecord> = {}) =>
      event("handoff.closed", { aiActionId: "a1", chatId: "h1" }, data);
    const works = await gather([closed()]);
    expect(heard(works)).toEqual([["g1", "chat:h1", 1]]);
    expect(works[0]).toMatchObject({ dueAt: after(2000) });
    expect(await gather([closed({ actor: agentRef("g1") })])).toEqual([]);
  });

  it("what became of a scheduled message goes only to who scheduled it, whoever has the chat", async () => {
    const { gather } = setup({ id: "g1" }, { id: "g2", reach: unassigned() });
    const failed = (
      author: { type: "user"; id: string } | { type: "agent"; id: string },
      data: Partial<AccountEventRecord> = {},
    ) =>
      event(
        "scheduled_message.failed",
        { chatId: "h1", assignee: agentRef("g2") },
        {
          payload: {
            chatId: "h1",
            deviceId: "v1",
            author,
            reason: "AGENT_NOT_ASSIGNEE",
          } as never,
          ...data,
        },
      );
    expect(heard(await gather([failed({ type: "agent", id: "g1" })]))).toEqual([
      ["g1", "chat:h1", 1],
    ]);
    // Of a member; and one it canceled itself.
    expect(await gather([failed({ type: "user", id: "u1" })])).toEqual([]);
    expect(
      await gather([
        failed({ type: "agent", id: "g1" }, { actor: agentRef("g1") }),
      ]),
    ).toEqual([]);
  });

  it("a handoff that was taken wakes who passed it on, about its chat or deal", async () => {
    const { gather, audience } = setup({ id: "g1" }, { id: "g2" });
    audience.askersOf.mockResolvedValue(
      new Map([
        ["a1", "g1"],
        ["a2", "g1"],
        ["a3", "g1"],
      ]),
    );
    const works = await gather([
      // It is with the user now, or with someone else.
      event("handoff.assumed", {
        aiActionId: "a1",
        chatId: "h1",
        assignee: agentRef("g2"),
      }),
      event("handoff.assumed", { aiActionId: "a2", dealId: "d1" }),
      event("handoff.assumed", { aiActionId: "a3" }),
    ]);
    expect(heard(works)).toEqual([
      ["g1", "chat:h1", 1],
      ["g1", "deal:d1", 1],
    ]);
    expect(works[0]).toMatchObject({ dueAt: after(2000) });
  });

  it("the changes of a contact go to who has its deals or its chats", async () => {
    const { gather, audience } = setup(
      { id: "g1" },
      { id: "g2" },
      { id: "g3" },
    );
    audience.holdersOf.mockResolvedValue([
      holder({ agentId: "g1", pipelineId: "p1" }),
      holder({ agentId: "g1", deviceId: "v1" }),
      holder({ agentId: "g2", deviceId: "v1" }),
      holder({ agentId: "g3", contactId: "c2", pipelineId: "p1" }),
    ]);
    const works = await gather([event("contact.updated", { contactId: "c1" })]);
    expect(heard(works)).toEqual([
      ["g1", "contact:c1", 1],
      ["g2", "contact:c1", 1],
    ]);
    expect(audience.holdersOf).toHaveBeenCalledExactlyOnceWith(ACCOUNT, ["c1"]);
  });

  it("what a contact did with an e-mail goes with its changes, to the same agents", async () => {
    const { gather, audience } = setup({ id: "g1" }, { id: "g2" });
    audience.holdersOf.mockResolvedValue([
      holder({ agentId: "g1", pipelineId: "p1" }),
    ]);
    const works = await gather([
      event("contact.updated", { contactId: "c1" }),
      event("email.clicked", { contactId: "c1" }),
      event("email.delivered", { contactId: "c1" }),
    ]);
    expect(heard(works)).toEqual([["g1", "contact:c1", 2]]);
  });

  it("a conversation that starts, written once per deal, is one event", async () => {
    const { gather, audience } = setup({ id: "g1" });
    audience.holdersOf.mockResolvedValue([
      holder({ agentId: "g1", pipelineId: "p1" }),
    ]);
    const start = { contactId: "c1", chatId: "h1", batchId: "b" };
    const works = await gather([
      event("chat.started", { ...start, dealId: "d1" }),
      event("chat.started", { ...start, dealId: "d2" }),
    ]);
    expect(heard(works)).toEqual([["g1", "chat:h1", 1]]);
  });

  describe("what is with nobody", () => {
    it("wakes who looks after it, in the pipelines and devices it chose", async () => {
      const { gather } = setup(
        { id: "all", reach: unassigned() },
        { id: "p1", reach: unassigned({ pipelineIds: ["p1"] }) },
        { id: "v2", reach: unassigned({ deviceIds: ["v2"] }) },
        { id: "own" },
      );
      const free = await gather([
        event("deal.created", { pipelineId: "p2" }),
        event(
          "chat.started",
          { chatId: "h1", contactId: "c1" },
          {
            payload: {
              by: "contact",
              channel: "WHATSAPP",
              chatId: "h1",
              deviceId: "v1",
            },
          },
        ),
      ]);
      expect(heard(free)).toEqual([
        ["all", "deal:d1", 1],
        // No device chosen: every one of them.
        ["v2", "deal:d1", 1],
        ["all", "chat:h1", 1],
        ["p1", "chat:h1", 1],
      ]);
      const taken = await gather([
        event("deal.created", { assignee: agentRef("someone") }),
      ]);
      expect(taken).toEqual([]);
    });

    it("a contact is with nobody when nobody has its deal or its chat", async () => {
      const { gather, audience } = setup(
        { id: "all", reach: unassigned() },
        { id: "p1", reach: unassigned({ pipelineIds: ["p1"] }) },
      );
      const changed = [event("contact.updated", { contactId: "c1" })];
      const whoHears = async (holders: ContactHolder[]) => {
        audience.holdersOf.mockResolvedValue(holders);
        return (await gather(changed)).map(({ agentId }) => agentId);
      };
      // With no deal and no chat it is in no pipeline that was chosen.
      expect(await whoHears([])).toEqual(["all"]);
      const free = { isFree: true, pipelineId: "p1" };
      expect(await whoHears([holder(free)])).toEqual(["all", "p1"]);
      expect(await whoHears([holder({ pipelineId: "p1" })])).toEqual([]);
    });
  });

  describe("a message", () => {
    const message = (
      subject: Partial<AccountEventRecord["subject"]> = {},
      isGroup = false,
      type: MessageEventType = "chat.message_received",
      data: Partial<AccountEventRecord> = {},
    ) =>
      event(
        type,
        { chatId: "h1", contactId: isGroup ? null : "c1", ...subject },
        {
          payload: {
            chatId: "h1",
            channel: "WHATSAPP",
            deviceId: "v1",
            messageId: "m1",
            messageType: "text",
            isGroup,
            by: "contact",
          },
          ...data,
        },
      );
    const all = { reach: unassigned() };

    it("wakes who has the chat, once for what comes together", async () => {
      const { gather, audience } = setup({ id: "g1" }, { id: "all", ...all });
      const mine = { assignee: agentRef("g1") };
      const works = await gather([message(mine), message(mine)]);
      expect(heard(works)).toEqual([["g1", "chat:h1", 2]]);
      expect(works[0]).toMatchObject({
        eventTypes: ["chat.message_received"],
        dueAt: after(15_000),
        gatherUntil: after(60_000),
      });
      // Whose it is was already said.
      expect(audience.holdersOf).toHaveBeenCalledExactlyOnceWith(ACCOUNT, []);
    });

    it("that the agent sent does not wake it; that it was not sent does", async () => {
      const { gather } = setup({ id: "g1" });
      const mine = { assignee: agentRef("g1") };
      const sent = message(mine, false, "chat.message_sent", {
        actor: { type: "agent", id: "g1", key: "g1", name: "g1" },
      });
      expect(await gather([sent])).toEqual([]);
      const failed = message(mine, false, "chat.message_failed");
      expect(heard(await gather([sent, failed]))).toEqual([
        ["g1", "chat:h1", 1],
      ]);
    });

    it("with nobody in the chat is of who has the contact's deal", async () => {
      const { gather, audience } = setup(
        { id: "g1" },
        { id: "g2" },
        { id: "all", ...all },
      );
      const whoHears = async (holders: ContactHolder[]) => {
        audience.holdersOf.mockResolvedValue(holders);
        return (await gather([message()])).map(({ agentId }) => agentId);
      };
      const deal = { pipelineId: "p1" };
      expect(await whoHears([holder({ ...deal, agentId: "g1" })])).toEqual([
        "g1",
      ]);
      // A person has it: no agent answers.
      expect(await whoHears([holder(deal)])).toEqual([]);
      expect(await whoHears([holder({ ...deal, isFree: true })])).toEqual([
        "all",
      ]);
      // Who has another chat of the contact has not this one.
      expect(
        await whoHears([holder({ deviceId: "v2", agentId: "g2" })]),
      ).toEqual(["all"]);
    });

    it("in a group wakes only who was given the group", async () => {
      const { gather } = setup({ id: "g1" }, { id: "all", ...all });
      expect(await gather([message({}, true)])).toEqual([]);
      const mine = { assignee: agentRef("g1") };
      expect(heard(await gather([message(mine, true)]))).toEqual([
        ["g1", "chat:h1", 1],
      ]);
    });

    it.each(["chat.updated", "chat.assigned", "chat.deleted"] as const)(
      "of a group with nobody, %s wakes nobody",
      async (type) => {
        const { gather } = setup({ id: "all", ...all });
        const about = (isGroup: boolean) =>
          event(
            type,
            { chatId: "h1" },
            {
              payload: {
                chatId: "h1",
                channel: "WHATSAPP",
                deviceId: "v1",
                isGroup,
              },
            },
          );
        expect(await gather([about(true)])).toEqual([]);
        expect(heard(await gather([about(false)]))).toEqual([
          ["all", "chat:h1", 1],
        ]);
      },
    );
  });
});
