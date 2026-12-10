import {
  ACCOUNT,
  PHONE,
  USER,
  setupNotices,
} from "@modules/ai-actions/test/notices-harness";

describe("DisconnectNotifierUseCase", () => {
  it("unlinks the number, removes the notifier and keeps the user's settings", async () => {
    const {
      disconnect,
      devices,
      gateway,
      settings,
      storage,
      pairNotifier,
      verifyPhone,
    } = await setupNotices();
    const notifierId = await pairNotifier();
    verifyPhone();
    settings.seed(ACCOUNT, { replyCursor: 42 });

    const view = await disconnect.execute(ACCOUNT, USER);

    expect(gateway.calls).toEqual([`logout:${notifierId}`]);
    expect(await devices.findNotifier(ACCOUNT)).toBeNull();
    expect(storage.deletePrefix).toHaveBeenCalled();
    expect(view).toMatchObject({ notifier: null, phone: PHONE });
    // The next notifier has a new log.
    expect((await settings.find(ACCOUNT))?.replyCursor).toBe(0);
  });

  it("removes nothing when the connector does not answer", async () => {
    const { disconnect, devices, gateway, pairNotifier } = await setupNotices();
    await pairNotifier();
    gateway.failure = new Error("connector away");
    await expect(disconnect.execute(ACCOUNT, USER)).rejects.toThrow();
    expect(await devices.findNotifier(ACCOUNT)).not.toBeNull();
  });

  it("is done already without a notifier", async () => {
    const { disconnect, gateway } = await setupNotices();
    expect(await disconnect.execute(ACCOUNT, USER)).toMatchObject({
      notifier: null,
    });
    expect(gateway.calls).toEqual([]);
  });
});
