import {
  ACCOUNT,
  setupNotices,
} from "@modules/ai-actions/test/notices-harness";

describe("GetNotifierQrUseCase", () => {
  it("has no QR without a notifier", async () => {
    const { qr, gateway } = await setupNotices();
    expect(await qr.execute(ACCOUNT)).toEqual({
      status: "DISCONNECTED",
      qr: null,
    });
    expect(gateway.calls).toEqual([]);
  });

  it("reads the QR only while the pairing waits for it", async () => {
    const { qr, devices, gateway } = await setupNotices();
    await devices.ensureNotifier(ACCOUNT);
    devices.patchNotifier(ACCOUNT, { status: "QR_PENDING" });
    gateway.qr = "2@qr";
    expect(await qr.execute(ACCOUNT)).toEqual({
      status: "QR_PENDING",
      qr: "2@qr",
    });

    devices.patchNotifier(ACCOUNT, { status: "CONNECTED" });
    expect(await qr.execute(ACCOUNT)).toEqual({
      status: "CONNECTED",
      qr: null,
    });
    expect(await qr.execute("other")).toEqual({
      status: "DISCONNECTED",
      qr: null,
    });
  });
});
