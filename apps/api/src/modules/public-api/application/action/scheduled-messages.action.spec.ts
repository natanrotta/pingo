import { CHANNEL_CAPABILITIES, type DeviceType } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { ChannelRegistry } from "@modules/conversations/application/service/channel-registry.service";
import {
  CancelScheduledMessageUseCase,
  CreateScheduledMessageUseCase,
  UpdateScheduledMessageUseCase,
} from "@modules/conversations/application/use-case/scheduled-messages";
import { chatIdOf } from "@modules/conversations/test/chat.factory";
import { FakeScheduledMessageQueue } from "@modules/conversations/test/fake-scheduled-message-queue";
import { InMemoryScheduledMessagesRepository } from "@modules/conversations/test/in-memory-scheduled-messages.repository";
import { ListDevicesUseCase } from "@modules/devices/application/use-case/devices";
import { makeDevice } from "@modules/devices/test/device.factory";
import { SCHEDULED_MESSAGES_TOOLS } from "@modules/public-api/application/service/scheduled-messages-tools.service";
import {
  type CrmWorld,
  crmWorld,
  dataOf,
} from "@modules/public-api/test/crm-actions-harness";
import { SCHEDULED_MESSAGES_ACTIONS } from "./scheduled-messages.action";

const instances = vi.hoisted(() => new Map<unknown, unknown>());

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (key: unknown) => instances.get(key) },
}));

const D1 = "3f1c2f0e-0000-4000-8000-000000000001";
const NOBODY = "7c1a1f0e-9d0b-4a53-8f39-3f0f1c1d2e3f";
const NOW = new Date("2027-01-04T12:00:00.000Z");
const TOMORROW = "2027-01-05T09:00:00-03:00";
const ANA = chatIdOf("ana@lid");

interface View {
  id: string;
  chatId: string;
  text: string;
  status: string;
  cancelOnReply: boolean;
  author: { type: string; id: string };
}

describe("the messages an agent schedules", () => {
  let world: CrmWorld;
  let scheduled: InMemoryScheduledMessagesRepository;
  let queue: FakeScheduledMessageQueue;

  const act = async <T = View>(name: string, args: unknown) =>
    dataOf<T>(await world.call(SCHEDULED_MESSAGES_ACTIONS, name, args));
  const use = async <T>(name: string, args: unknown) =>
    dataOf<T>(await world.call(SCHEDULED_MESSAGES_TOOLS, name, args));
  const schedule = (args: object = {}) =>
    act("messages_schedule", {
      chatJid: "ana@lid",
      text: "Tudo certo com a proposta?",
      scheduledAt: TOMORROW,
      ...args,
    });

  beforeEach(async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    world = await crmWorld(instances);
    scheduled = new InMemoryScheduledMessagesRepository();
    queue = new FakeScheduledMessageQueue();
    // Ids as the database gives them.
    const add = scheduled.add.bind(scheduled);
    let made = 0;
    scheduled.add = (row = {}) =>
      add({
        id: `3f1c2f0e-0000-4000-8000-0000000001${String(++made).padStart(2, "0")}`,
        ...row,
      });
    const { conversations } = world;
    conversations.addChat({
      accountId: "a",
      deviceId: D1,
      jid: "ana@lid",
      name: "Ana",
    });
    instances
      .set(DI_TOKENS.ConversationsRepository, conversations)
      .set(DI_TOKENS.ScheduledMessagesRepository, scheduled)
      .set(ListDevicesUseCase, {
        execute: async () => [makeDevice({ id: D1 }).toJSON()],
      })
      .set(ChannelRegistry, {
        capabilities: (type: DeviceType) => CHANNEL_CAPABILITIES[type],
      })
      .set(
        CreateScheduledMessageUseCase,
        new CreateScheduledMessageUseCase(scheduled, conversations, queue),
      )
      .set(
        UpdateScheduledMessageUseCase,
        new UpdateScheduledMessageUseCase(scheduled, queue),
      )
      .set(
        CancelScheduledMessageUseCase,
        new CancelScheduledMessageUseCase(scheduled),
      );
  });
  afterEach(() => vi.useRealTimers());

  it("schedules as the agent, called off by an answer unless it says otherwise", async () => {
    const create = vi.spyOn(scheduled, "create");
    const saved = await schedule();
    expect(saved).toMatchObject({
      chatId: ANA,
      status: "SCHEDULED",
      cancelOnReply: true,
      author: { type: "agent", id: world.agent.id },
    });
    expect(queue.asked).toMatchObject([
      { id: saved.id, scheduledAt: new Date(TOMORROW) },
    ]);
    const action = world.lastAction()!;
    expect(action).toMatchObject({
      kind: "schedule_message",
      status: "executed",
      title: "Agendar mensagem",
      summary: "Tudo certo com a proposta?",
      chatId: ANA,
    });
    // What becomes of it is told in this same action.
    expect(create.mock.calls[0]![0]).toMatchObject({ aiActionId: action.id });
    expect((await schedule({ cancelOnReply: false })).cancelOnReply).toBe(
      false,
    );
  });

  it("the approval shows when, what an answer does and the text; the yes schedules it", async () => {
    world.policy({ schedule_message: "approval" });
    const { status, actionId } = await act<{
      status: string;
      actionId: string;
    }>("messages_schedule", {
      chatJid: "ana@lid",
      text: "Oi",
      scheduledAt: TOMORROW,
    });
    expect(status).toBe("pending_approval");
    expect(queue.asked).toEqual([]);
    expect(world.lastAction()!.body).toEqual({
      version: 1,
      blocks: [
        {
          type: "fields",
          items: [
            { label: "Envio", value: expect.stringContaining("(UTC)") },
            {
              label: "Se a pessoa responder antes",
              value: "Cancela o envio",
            },
          ],
        },
        { type: "message", text: "Oi" },
      ],
    });
    await world.approve(SCHEDULED_MESSAGES_ACTIONS, actionId);
    expect(queue.asked).toHaveLength(1);
  });

  it("an approval that comes too late schedules nothing", async () => {
    world.policy({ schedule_message: "approval" });
    const { actionId } = await act<{ actionId: string }>("messages_schedule", {
      chatJid: "ana@lid",
      text: "Oi",
      scheduledAt: TOMORROW,
    });
    vi.setSystemTime(new Date("2027-01-05T11:58:00.000Z"));
    await expect(
      world.approve(SCHEDULED_MESSAGES_ACTIONS, actionId),
    ).rejects.toMatchObject({ code: "SCHEDULED_MESSAGE_TIME_INVALID" });
    expect(queue.asked).toEqual([]);
  });

  it.each([
    [true, "SCHEDULED_MESSAGE_REPLIED"],
    [false, null],
  ])(
    "an answer that came while the approval waited, with cancelOnReply %s",
    async (cancelOnReply, refusal) => {
      world.policy({ schedule_message: "approval" });
      // Whenever the agent asks, this person writes after it.
      world.conversations.addChat({
        accountId: "a",
        deviceId: D1,
        jid: "leo@lid",
        lastInboundAt: new Date("2099-01-01T00:00:00.000Z"),
      });
      const ask = (name: string, args: object) =>
        act<{ actionId: string }>(name, args);
      const { actionId } = await ask("messages_schedule", {
        chatJid: "leo@lid",
        text: "Ainda está aí?",
        scheduledAt: TOMORROW,
        cancelOnReply,
      });
      // One that failed, which the agent asks to schedule again.
      const failed = scheduled.add({
        accountId: "a",
        chatId: chatIdOf("leo@lid"),
        status: "FAILED",
        error: "WINDOW_CLOSED",
        cancelOnReply,
        author: {
          type: "agent",
          id: world.agent.id,
          name: "sdr-bot",
          color: 0,
        },
      });
      const again = await ask("scheduled_messages_update", {
        scheduledMessageId: failed.id,
        scheduledAt: TOMORROW,
      });
      for (const id of [actionId, again.actionId]) {
        const yes = world.approve(SCHEDULED_MESSAGES_ACTIONS, id);
        if (refusal) await expect(yes).rejects.toMatchObject({ code: refusal });
        else await expect(yes).resolves.toMatchObject({ status: "SCHEDULED" });
      }
      expect(queue.asked).toHaveLength(refusal ? 0 : 2);
    },
  );

  it("is no way around the rule of a message sent now", async () => {
    world.policy({ send_message: "blocked" });
    await expect(schedule()).rejects.toMatchObject({
      code: "AGENT_ACTION_BLOCKED",
    });
  });

  it("in a group, it is the policy's message to a group", async () => {
    world.conversations.addChat({
      accountId: "a",
      deviceId: D1,
      jid: "1@g.us",
      isGroup: true,
    });
    await schedule({ chatJid: "1@g.us" });
    expect(world.lastAction()).toMatchObject({ kind: "send_group_message" });
    world.policy({ schedule_message: "blocked" });
    await expect(schedule({ chatJid: "1@g.us" })).rejects.toMatchObject({
      code: "AGENT_ACTION_BLOCKED",
    });
  });

  it("needs a chat that exists and a time ahead", async () => {
    await expect(schedule({ chatJid: "bia@lid" })).rejects.toMatchObject({
      code: "CHAT_NOT_FOUND",
    });
    await expect(
      schedule({ scheduledAt: "2027-01-04T12:01:00Z" }),
    ).rejects.toMatchObject({ code: "SCHEDULED_MESSAGE_TIME_INVALID" });
    expect(queue.asked).toEqual([]);
  });

  it("changes its own, and does not find what somebody else scheduled", async () => {
    const { id } = await schedule();
    const changed = await act("scheduled_messages_update", {
      scheduledMessageId: id,
      text: "Podemos falar?",
    });
    expect(changed).toMatchObject({
      id,
      text: "Podemos falar?",
      cancelOnReply: true,
    });
    expect(world.lastAction()).toMatchObject({
      kind: "schedule_message",
      title: "Alterar mensagem agendada",
      chatId: ANA,
    });
    const ofMember = scheduled.add({ accountId: "a", chatId: ANA });
    for (const other of [ofMember.id, NOBODY]) {
      await expect(
        act("scheduled_messages_update", {
          scheduledMessageId: other,
          text: "x",
        }),
      ).rejects.toMatchObject({ code: "SCHEDULED_MESSAGE_NOT_FOUND" });
      await expect(
        use("scheduled_messages_cancel", { scheduledMessageId: other }),
      ).rejects.toMatchObject({ code: "SCHEDULED_MESSAGE_NOT_FOUND" });
    }
  });

  it("cancels its own, as the agent, with no approval", async () => {
    world.policy({ schedule_message: "direct" });
    const { id } = await schedule();
    world.policy({ schedule_message: "approval" });
    await expect(
      use("scheduled_messages_cancel", { scheduledMessageId: id }),
    ).resolves.toEqual({ scheduledMessageId: id, status: "CANCELED" });
    expect(scheduled.canceled).toMatchObject([
      { id, origin: { actor: { type: "agent", agentId: world.agent.id } } },
    ]);
  });

  it("lists its own of every chat, or everything of one", async () => {
    const mine = await schedule();
    const ofMember = scheduled.add({
      accountId: "a",
      chatId: ANA,
      status: "FAILED",
      error: "WINDOW_CLOSED",
    });
    type Page = { items: View[]; hasMore: boolean };
    const own = await use<Page>("scheduled_messages_list", {});
    expect(own).toMatchObject({ items: [{ id: mine.id }], hasMore: false });
    const all = await use<Page>("scheduled_messages_list", {
      chatJid: "ana@lid",
    });
    expect(all.items).toHaveLength(2);
    expect(all.items.find(({ id }) => id === ofMember.id)).toMatchObject({
      author: { type: "user" },
      status: "FAILED",
      error: { code: "WINDOW_CLOSED" },
    });
    await expect(
      use("scheduled_messages_list", { chatJid: "bia@lid" }),
    ).rejects.toMatchObject({ code: "CHAT_NOT_FOUND" });
  });
});
