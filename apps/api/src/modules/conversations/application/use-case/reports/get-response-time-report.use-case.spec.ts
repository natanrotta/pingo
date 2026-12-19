import { availableCapacity } from "@test/work-capacity";
import { InMemoryConversationsRepository } from "@modules/conversations/test/in-memory-conversations.repository";
import { InMemoryDevicesRepository } from "@modules/devices/test/in-memory-devices.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { GetResponseTimeReportUseCase } from "./get-response-time-report.use-case";

const ACCOUNT = "a";
const at = (minute: number) => new Date(Date.UTC(2026, 0, 10, 12, minute));
const period = { from: at(0), to: at(60) };

describe("GetResponseTimeReportUseCase", () => {
  let devices: InMemoryDevicesRepository;
  let conversations: InMemoryConversationsRepository;
  let sut: GetResponseTimeReportUseCase;

  const said = (
    chatJid: string,
    minute: number,
    fromMe = false,
    overrides: Parameters<
      InMemoryConversationsRepository["addMessage"]
    >[0] extends infer Message
      ? Partial<Message>
      : never = {},
  ) =>
    conversations.addMessage({
      deviceId: "d1",
      chatJid,
      fromMe,
      sentAt: at(minute),
      ...overrides,
    });

  beforeEach(() => {
    devices = new InMemoryDevicesRepository();
    conversations = new InMemoryConversationsRepository(ACCOUNT);
    devices.seed({ id: "d1", accountId: ACCOUNT, name: "Vendas" });
    devices.seed({ id: "d2", accountId: ACCOUNT, name: "Suporte" });
    conversations.addChat({ deviceId: "d1", jid: "ana@lid" });
    conversations.addChat({ deviceId: "d1", jid: "bia@lid" });
    conversations.addChat({ deviceId: "d2", jid: "caio@lid" });
    sut = new GetResponseTimeReportUseCase(
      availableCapacity,
      devices,
      conversations,
    );
  });

  it("measures each wait from the person's first message to our next one", async () => {
    // Ana: two messages, answered 10 min after the first; then again, 2 min.
    said("ana@lid", 0);
    said("ana@lid", 5);
    said("ana@lid", 10, true);
    said("ana@lid", 12, true);
    said("ana@lid", 20);
    said("ana@lid", 22, true);
    // Bia still waits.
    said("bia@lid", 30);
    // Another device: 6 min.
    said("caio@lid", 1, false, { deviceId: "d2" });
    said("caio@lid", 7, true, { deviceId: "d2" });

    const report = await sut.execute(ACCOUNT, period);

    expect(report).toEqual({
      from: period.from.toISOString(),
      to: period.to.toISOString(),
      total: {
        answered: 3,
        waiting: 1,
        averageSeconds: 360,
        medianSeconds: 360,
      },
      devices: [
        {
          deviceId: "d1",
          name: "Vendas",
          type: "WHATSAPP",
          answered: 2,
          waiting: 1,
          averageSeconds: 360,
          medianSeconds: 360,
        },
        {
          deviceId: "d2",
          name: "Suporte",
          type: "WHATSAPP",
          answered: 1,
          waiting: 0,
          averageSeconds: 360,
          medianSeconds: 360,
        },
      ],
    });
  });

  it("leaves out groups, reactions, failed sends and what began outside the period", async () => {
    conversations.addChat({ deviceId: "d1", jid: "team@g.us" });
    said("team@g.us", 1);
    said("team@g.us", 2, true);
    said("ana@lid", 1);
    said("ana@lid", 2, true, { type: "reaction" });
    said("ana@lid", 3, true, { status: "FAILED" });
    said("ana@lid", 9, true);
    // After the period: neither a wait nor counted.
    said("bia@lid", 61);

    const { total } = await sut.execute(ACCOUNT, period);

    expect(total).toEqual({
      answered: 1,
      waiting: 0,
      averageSeconds: 480,
      medianSeconds: 480,
    });
  });

  it("answers with empty numbers when nobody wrote", async () => {
    expect(await sut.execute(ACCOUNT, period)).toMatchObject({
      total: {
        answered: 0,
        waiting: 0,
        averageSeconds: null,
        medianSeconds: null,
      },
      devices: [],
    });
  });

  it("reads one device when asked", async () => {
    said("ana@lid", 0);
    said("caio@lid", 1, false, { deviceId: "d2" });

    const report = await sut.execute(ACCOUNT, { ...period, deviceId: "d2" });

    expect(report.total).toMatchObject({ answered: 0, waiting: 1 });
    expect(report.devices.map(({ deviceId }) => deviceId)).toEqual(["d2"]);
  });

  it("refuses a device of another account", async () => {
    devices.seed({ id: "other", accountId: "b" });

    await expect(
      sut.execute(ACCOUNT, { ...period, deviceId: "other" }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEVICE_NOT_FOUND });
  });

  it("never reads another account's messages", async () => {
    conversations.addChat({ accountId: "b", deviceId: "x", jid: "dora@lid" });
    conversations.addMessage({
      accountId: "b",
      deviceId: "x",
      chatJid: "dora@lid",
      sentAt: at(1),
    });

    expect((await sut.execute(ACCOUNT, period)).total.waiting).toBe(0);
  });
});
