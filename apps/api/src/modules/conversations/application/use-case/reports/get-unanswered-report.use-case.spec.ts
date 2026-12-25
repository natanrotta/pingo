import { availableCapacity } from "@test/work-capacity";
import { InMemoryConversationsRepository } from "@modules/conversations/test/in-memory-conversations.repository";
import { chatIdOf } from "@modules/conversations/test/chat.factory";
import { InMemoryDevicesRepository } from "@modules/devices/test/in-memory-devices.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { GetUnansweredReportUseCase } from "./get-unanswered-report.use-case";

const ACCOUNT = "a";
const at = (hour: number) => new Date(Date.UTC(2026, 0, 10, hour));

describe("GetUnansweredReportUseCase", () => {
  let devices: InMemoryDevicesRepository;
  let conversations: InMemoryConversationsRepository;
  let sut: GetUnansweredReportUseCase;
  const defaults = { includeGroups: false, limit: 10 };

  beforeEach(() => {
    devices = new InMemoryDevicesRepository();
    conversations = new InMemoryConversationsRepository(ACCOUNT);
    devices.seed({ id: "d1", accountId: ACCOUNT });
    devices.seed({ id: "d2", accountId: ACCOUNT });
    conversations.addChat({
      deviceId: "d1",
      jid: "ana@lid",
      name: "Ana",
      waitingSince: at(9),
    });
    conversations.addChat({
      deviceId: "d2",
      jid: "bia@lid",
      waitingSince: at(7),
    });
    conversations.addChat({ deviceId: "d1", jid: "caio@lid" });
    conversations.addChat({
      deviceId: "d1",
      jid: "team@g.us",
      waitingSince: at(6),
    });
    conversations.addChat({
      deviceId: "d1",
      jid: "gone@lid",
      waitingSince: at(5),
      deletedAt: at(8),
    });
    conversations.addChat({
      accountId: "b",
      deviceId: "x",
      jid: "dora@lid",
      waitingSince: at(1),
    });
    sut = new GetUnansweredReportUseCase(
      availableCapacity,
      devices,
      conversations,
    );
  });

  it("counts who waits and lists the longest waits first", async () => {
    const report = await sut.execute(ACCOUNT, defaults);

    expect(report.total).toBe(2);
    expect(report.hasMore).toBe(false);
    expect(report.oldest.map(({ chatId }) => chatId)).toEqual([
      chatIdOf("bia@lid"),
      chatIdOf("ana@lid"),
    ]);
    expect(report.oldest[1]).toEqual({
      chatId: chatIdOf("ana@lid"),
      deviceId: "d1",
      type: "WHATSAPP",
      jid: "ana@lid",
      name: "Ana",
      phone: null,
      contactId: null,
      isGroup: false,
      waitingSince: at(9).toISOString(),
      lastMessageAt: new Date("2025-01-01").toISOString(),
      unreadCount: 0,
      windowClosesAt: null,
      assignee: null,
    });
  });

  it("says there are more than it lists", async () => {
    const report = await sut.execute(ACCOUNT, { ...defaults, limit: 1 });

    expect(report).toMatchObject({ total: 2, hasMore: true });
    expect(report.oldest).toHaveLength(1);
  });

  it("filters by device, by groups and by since when it waits", async () => {
    expect(
      (await sut.execute(ACCOUNT, { ...defaults, deviceId: "d1" })).total,
    ).toBe(1);
    expect(
      (await sut.execute(ACCOUNT, { ...defaults, includeGroups: true }))
        .oldest[0]?.isGroup,
    ).toBe(true);
    expect(
      (
        await sut.execute(ACCOUNT, {
          ...defaults,
          since: { from: at(8), to: at(10) },
        })
      ).oldest.map(({ chatId }) => chatId),
    ).toEqual([chatIdOf("ana@lid")]);
    expect(
      (await sut.execute(ACCOUNT, { ...defaults, since: { to: at(8) } })).total,
    ).toBe(1);
  });

  it("filters by who has them", async () => {
    const total = async (assignee: "user" | "none") =>
      (await sut.execute(ACCOUNT, { ...defaults, assignee })).total;
    expect(await total("none")).toBe(2);
    expect(await total("user")).toBe(0);
  });

  it("refuses a device of another account", async () => {
    devices.seed({ id: "other", accountId: "b" });

    await expect(
      sut.execute(ACCOUNT, { ...defaults, deviceId: "other" }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEVICE_NOT_FOUND });
  });
});
