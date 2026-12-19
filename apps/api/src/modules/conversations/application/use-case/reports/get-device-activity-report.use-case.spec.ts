import { availableCapacity } from "@test/work-capacity";
import { InMemoryConversationsRepository } from "@modules/conversations/test/in-memory-conversations.repository";
import { InMemoryDevicesRepository } from "@modules/devices/test/in-memory-devices.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { GetDeviceActivityReportUseCase } from "./get-device-activity-report.use-case";

const ACCOUNT = "a";
const period = {
  from: new Date("2026-01-10T03:00:00Z"),
  to: new Date("2026-01-12T03:00:00Z"),
  timeZone: "America/Sao_Paulo",
};

describe("GetDeviceActivityReportUseCase", () => {
  let devices: InMemoryDevicesRepository;
  let conversations: InMemoryConversationsRepository;
  let sut: GetDeviceActivityReportUseCase;

  const said = (
    chatJid: string,
    sentAt: string,
    fromMe = false,
    deviceId = "d1",
  ) =>
    conversations.addMessage({
      deviceId,
      chatJid,
      fromMe,
      sentAt: new Date(sentAt),
    });

  beforeEach(() => {
    devices = new InMemoryDevicesRepository();
    conversations = new InMemoryConversationsRepository(ACCOUNT);
    devices.seed({ id: "d1", accountId: ACCOUNT, name: "Vendas" });
    devices.seed({ id: "d2", accountId: ACCOUNT, name: "Suporte" });
    conversations.addChat({ deviceId: "d1", jid: "ana@lid" });
    conversations.addChat({ deviceId: "d1", jid: "bia@lid" });
    conversations.addChat({ deviceId: "d2", jid: "caio@lid" });
    sut = new GetDeviceActivityReportUseCase(
      availableCapacity,
      devices,
      conversations,
    );
  });

  it("counts chats and messages per day of the time zone, per device", async () => {
    // 02:30 UTC of the 11th is still the 10th in São Paulo.
    said("ana@lid", "2026-01-10T15:00:00Z");
    said("ana@lid", "2026-01-11T02:30:00Z", true);
    said("bia@lid", "2026-01-10T16:00:00Z");
    said("bia@lid", "2026-01-11T12:00:00Z", true);
    // Outside the period.
    said("ana@lid", "2026-01-10T02:59:00Z");
    said("ana@lid", "2026-01-12T03:00:00Z");

    const report = await sut.execute(ACCOUNT, period);

    expect(report).toEqual({
      from: period.from.toISOString(),
      to: period.to.toISOString(),
      timeZone: "America/Sao_Paulo",
      devices: [
        {
          deviceId: "d1",
          name: "Vendas",
          type: "WHATSAPP",
          inbound: 2,
          outbound: 2,
          days: [
            { day: "2026-01-10", chats: 2, inbound: 2, outbound: 1 },
            { day: "2026-01-11", chats: 1, inbound: 0, outbound: 1 },
          ],
        },
        {
          deviceId: "d2",
          name: "Suporte",
          type: "WHATSAPP",
          inbound: 0,
          outbound: 0,
          days: [],
        },
      ],
    });
  });

  it("reads one device when asked", async () => {
    said("ana@lid", "2026-01-10T15:00:00Z");
    said("caio@lid", "2026-01-10T15:00:00Z", false, "d2");

    const report = await sut.execute(ACCOUNT, { ...period, deviceId: "d2" });

    expect(report.devices).toEqual([
      expect.objectContaining({ deviceId: "d2", inbound: 1 }),
    ]);
  });

  it("refuses a device of another account", async () => {
    devices.seed({ id: "other", accountId: "b" });

    await expect(
      sut.execute(ACCOUNT, { ...period, deviceId: "other" }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEVICE_NOT_FOUND });
  });
});
