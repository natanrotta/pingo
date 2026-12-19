import { InMemoryDevicesRepository } from "@modules/devices/test/in-memory-devices.repository";
import { mockDeviceProfilesRepository } from "@modules/devices/test/mock-device-profiles.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { RequestDeviceProfileRefreshUseCase } from "./request-device-profile-refresh.use-case";

describe("RequestDeviceProfileRefreshUseCase", () => {
  function setup() {
    const devices = new InMemoryDevicesRepository();
    const profiles = mockDeviceProfilesRepository();
    const queue = { refresh: vi.fn() };
    const sut = new RequestDeviceProfileRefreshUseCase(
      profiles,
      devices,
      queue,
    );
    return { devices, profiles, queue, sut };
  }

  it.each(["seed", "seedOfficial", "seedInstagram"] as const)(
    "saves the request, asks the job for it, and answers with the device (%s)",
    async (seed) => {
      const { devices, profiles, queue, sut } = setup();
      const device = devices[seed]({ accountId: "a" });

      const result = await sut.execute("a", device.id);

      expect(result.id).toBe(device.id);
      expect(profiles.request).toHaveBeenCalledWith(
        "a",
        device.id,
        expect.any(Date),
      );
      expect(queue.refresh).toHaveBeenCalledWith(device.id, undefined);
    },
  );

  it("sends the time of the click to the worker", async () => {
    const { devices, profiles, queue, sut } = setup();
    const device = devices.seed({ accountId: "a" });
    await sut.execute("a", device.id, true);
    expect(queue.refresh).toHaveBeenCalledWith(
      device.id,
      profiles.request.mock.calls[0]![2].getTime(),
    );
  });

  it("never touches another account's device", async () => {
    const { profiles, queue, sut } = setup();
    profiles.request.mockResolvedValue(false);
    await expect(sut.execute("a", "foreign")).rejects.toMatchObject({
      code: ErrorCodes.DEVICE_NOT_FOUND,
    });
    expect(queue.refresh).not.toHaveBeenCalled();
  });

  it("a refresh the queue cannot take ends at once (not refreshing forever) and is raised", async () => {
    const { devices, profiles, queue, sut } = setup();
    const device = devices.seed({ accountId: "a" });
    queue.refresh.mockRejectedValue(new Error("queue down"));
    await expect(sut.execute("a", device.id)).rejects.toThrow("queue down");
    expect(profiles.endInternal).toHaveBeenCalledWith(
      device.id,
      expect.any(Date),
    );
  });
});
