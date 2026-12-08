import {
  ACCOUNT,
  USER,
  setupNotices,
} from "@modules/ai-actions/test/notices-harness";

describe("ConnectNotifierUseCase", () => {
  it("creates the notifier once and asks the connector to bring it up", async () => {
    const { connect, devices, gateway } = await setupNotices();
    const first = await connect.execute(ACCOUNT, USER);
    await connect.execute(ACCOUNT, USER);

    const notifier = await devices.findNotifier(ACCOUNT);
    expect(first.notifier).toMatchObject({ status: "DISCONNECTED" });
    expect(gateway.calls).toEqual([
      `connect:${notifier!.id}`,
      `connect:${notifier!.id}`,
    ]);
    expect(await devices.listNotifiersInternal()).toHaveLength(1);
  });

  it("the notifier is no device of the account", async () => {
    const { connect, devices } = await setupNotices();
    await connect.execute(ACCOUNT, USER);
    const notifier = await devices.findNotifier(ACCOUNT);

    expect(await devices.list(ACCOUNT)).toEqual([]);
    expect(await devices.findById(ACCOUNT, notifier!.id)).toBeNull();
    expect(await devices.findNotifier("other")).toBeNull();
  });

  it("raises what the connector answers", async () => {
    const { connect, gateway } = await setupNotices();
    gateway.failure = new Error("connector away");
    await expect(connect.execute(ACCOUNT, USER)).rejects.toThrow(
      "connector away",
    );
  });
});
