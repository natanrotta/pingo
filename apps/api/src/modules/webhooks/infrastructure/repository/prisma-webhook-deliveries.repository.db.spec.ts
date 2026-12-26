import type { DeviceWebhooks } from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import type { WebhookEvent } from "@modules/webhooks/domain/entity/webhook-event";
import { noTestDatabase, seedDevice, type SeededDevice } from "@test/database";
import { PrismaWebhookDeliveriesRepository } from "./prisma-webhook-deliveries.repository";

describe.skipIf(noTestDatabase)(
  "PrismaWebhookDeliveriesRepository (Postgres)",
  () => {
    const sut = new PrismaWebhookDeliveriesRepository();
    const lease = () => new Date(Date.now() + 60_000);
    let device: SeededDevice;

    const delivery = (
      seq: number,
      hook: keyof DeviceWebhooks = "onMessageStatus",
      type: WebhookEvent["type"] = "message.status",
      notBefore = new Date(),
    ) => ({
      hook,
      notBefore,
      event: {
        eventId: `evt_${device.deviceId}_${seq}`,
        type,
        deviceId: device.deviceId,
        seq,
        timestamp: "2025-01-01T00:00:00.000Z",
        data: { messageId: "m", status: "READ", reason: null },
      } as WebhookEvent,
    });
    const fanOut = (
      fromSeq: number,
      toSeq: number,
      deliveries: ReturnType<typeof delivery>[] = [],
      cancelDisconnectsBefore: number | null = null,
    ) =>
      sut.fanOut({
        deviceId: device.deviceId,
        fromSeq,
        toSeq,
        publications: [],
        deliveries,
        cancelDisconnectsBefore,
      });
    const target = (hook: keyof DeviceWebhooks = "onMessageStatus") => ({
      deviceId: device.deviceId,
      hook,
    });
    const claim = (hook?: keyof DeviceWebhooks) =>
      sut.claimNext(target(hook), lease());
    const claimedSeq = async (hook?: keyof DeviceWebhooks) =>
      (await claim(hook))?.event?.seq;
    const minutes = (count: number) => new Date(Date.now() + count * 60_000);
    const fail = (
      claim: Parameters<typeof sut.markFailed>[0],
      retryAt: Date | null,
    ) =>
      sut.markFailed(claim, { statusCode: 503, error: "http_error", retryAt });

    beforeEach(async () => {
      device = await seedDevice();
      await prisma.device_event_stream.create({
        data: { device_id: device.deviceId, last_seq: 10 },
      });
    });
    afterEach(() => device.remove());

    it("checks every device fact before committing the cursor", async () => {
      await expect(
        sut.fanOut({
          deviceId: device.deviceId,
          fromSeq: 0,
          toSeq: 1,
          publications: [{ seq: 1, disposition: "routed" }],
          deliveries: [delivery(1)],
          cancelDisconnectsBefore: null,
        }),
      ).rejects.toThrow();
      expect((await sut.findStream(device.deviceId))!.relayedSeq).toBe(0);
      expect(await claim()).toBeNull();
    });
    it("never reserves a delivery whose lease would outlive its payload", async () => {
      await fanOut(0, 1, [delivery(1)]);
      await prisma.webhook_delivery.updateMany({
        where: { device_id: device.deviceId },
        data: { created_at: new Date(Date.now() - 7 * 86400000 + 30000) },
      });
      expect((await claim())?.terminalFailure).toBe("expired");
      expect(await claim()).toBeNull();
      const snapshot = await sut.operations(device.accountId, {
        view: "history",
      });
      expect(snapshot.items).toMatchObject([
        {
          destination: "device",
          attempt: 0,
          error: "expired",
          state: "expired",
        },
      ]);
    });

    it("fans each event out once, even with two processes", async () => {
      const results = await Promise.all([
        fanOut(0, 1, [delivery(1)]),
        fanOut(0, 1, [delivery(1)]),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await claimedSeq()).toBe(1);
      expect(
        await prisma.webhook_delivery.count({
          where: { device_id: device.deviceId },
        }),
      ).toBe(1);
      expect(await sut.findStream(device.deviceId)).toEqual({
        relayedSeq: 1,
        lastSeq: 10,
      });
      expect(await sut.findStream("unknown")).toBeNull();
    });

    it("moves the position only if the deliveries were saved", async () => {
      // The second one breaks the unique key of an event and a URL.
      await expect(fanOut(0, 2, [delivery(1), delivery(1)])).rejects.toThrow();
      expect((await sut.findStream(device.deviceId))!.relayedSeq).toBe(0);
      expect(await claim()).toBeNull();
      expect(await fanOut(0, 2, [delivery(1), delivery(2)])).toBe(true);
    });

    it("keeps the event in clear", async () => {
      await fanOut(0, 1, [delivery(1)]);
      const row = await prisma.webhook_delivery.findFirstOrThrow({
        where: { device_id: device.deviceId },
      });
      expect(row.payload).toBe(JSON.stringify(delivery(1).event));
      expect((await claim())?.event).toEqual(delivery(1).event);
    });

    it("delivers each URL in order, and one URL does not hold another", async () => {
      await fanOut(0, 3, [
        delivery(1),
        delivery(2),
        delivery(3, "onReceive", "message.received"),
      ]);
      const first = await claim();
      expect(first?.event?.seq).toBe(1);
      expect(await claimedSeq("onReceive")).toBe(3);
      expect(await claim()).toBeNull(); // leased, and 2 waits for 1

      await sut.markDelivered(first!, 200);
      expect(await claimedSeq()).toBe(2);
    });

    it("the oldest one that waits for a retry holds back its own URL only", async () => {
      const other = await seedDevice();
      try {
        await fanOut(0, 3, [
          delivery(1),
          delivery(2),
          delivery(3, "onReceive", "message.received"),
        ]);
        await prisma.webhook_delivery.create({
          data: {
            device_id: other.deviceId,
            event_seq: 1,
            event_type: "message.status",
            hook: "onMessageStatus",
            payload: "v1.not-converted",
          },
        });
        const retryAt = minutes(1);
        await fail((await claim())!, retryAt);

        expect(await claim()).toBeNull();
        expect(await sut.nextAttemptAt(target())).toEqual(retryAt);
        expect(await claimedSeq("onReceive")).toBe(3);
        const elsewhere = await sut.claimNext(
          { deviceId: other.deviceId, hook: "onMessageStatus" },
          lease(),
        );
        expect(elsewhere).toMatchObject({ event: null, attempts: 1 });

        // Due again: the same one, and not the one behind it.
        await prisma.webhook_delivery.updateMany({
          where: { device_id: device.deviceId, event_seq: 1 },
          data: { next_attempt_at: minutes(-1) },
        });
        const again = await claim();
        expect([again?.event?.seq, again?.attempts]).toEqual([1, 2]);
      } finally {
        await other.remove();
      }
    });

    it("ignores late results after a new claim and after acceptance", async () => {
      await fanOut(0, 1, [delivery(1)]);
      const old = (await sut.claimNext(target(), minutes(-1)))!;
      const current = (await claim())!;
      await sut.markDelivered(old, 200);
      expect(await sut.nextAttemptAt(target())).not.toBeNull();
      await sut.markDelivered(current, 202);
      await fail(old, null);
      const row = await prisma.webhook_delivery.findUniqueOrThrow({
        where: { id: current.id },
      });
      expect(row).toMatchObject({ status: "DELIVERED", last_status_code: 202 });
      expect(old.claimId).not.toBe(current.claimId);
      const history = await prisma.delivery_attempt.findMany({
        where: { delivery_id: current.id },
        orderBy: { attempt: "asc" },
      });
      expect(history).toMatchObject([
        { id: old.claimId, outcome: "interrupted", http_code: null },
        { id: current.claimId, outcome: "accepted", http_code: 202 },
      ]);
    });

    it("a delivery comes back only when its lease ends", async () => {
      await fanOut(0, 1, [delivery(1)]);
      const ends = new Date(Date.now() + 150);
      expect((await sut.claimNext(target(), ends))?.attempts).toBe(1);
      expect(await sut.nextAttemptAt(target())).toEqual(ends);
      expect(await claim()).toBeNull();

      await new Promise((resolve) => setTimeout(resolve, 200));
      expect((await claim())?.attempts).toBe(2);
    });

    it("many processes never claim the same delivery, or the next one too soon", async () => {
      await fanOut(0, 2, [delivery(1), delivery(2)]);
      for (const seq of [1, 2]) {
        const claims = await Promise.all(
          Array.from({ length: 8 }, () => claim()),
        );
        const [won, ...others] = claims.filter(Boolean);
        expect(won?.event?.seq).toBe(seq);
        expect(won?.attempts).toBe(1);
        expect(others).toEqual([]);
        await sut.markDelivered(won!, 200);
      }
      expect(await claim()).toBeNull();
      expect(await sut.nextAttemptAt(target())).toBeNull();
    });

    it("two processes deliver a whole queue once, and in order", async () => {
      const total = 10;
      await fanOut(
        0,
        total,
        Array.from({ length: total }, (_, index) => delivery(index + 1)),
      );
      const sent: number[] = [];
      const work = async () => {
        while (await sut.nextAttemptAt(target())) {
          const claimed = await claim();
          if (!claimed) continue;
          sent.push(claimed.event!.seq);
          await sut.markDelivered(claimed, 200);
        }
      };
      await Promise.all([work(), work(), work()]);
      expect(sent).toEqual(Array.from({ length: total }, (_, i) => i + 1));
    });

    it("a dead delivery frees the next one, and can be resent by its owner only", async () => {
      await fanOut(0, 2, [delivery(1), delivery(2)]);
      const first = await claim();
      await fail(first!, null);
      expect(await claimedSeq()).toBe(2);

      const resend = (accountId: string, deviceId = device.deviceId) =>
        sut.resend(accountId, deviceId, first!.id);
      expect(await resend("another")).toBeNull();
      expect(await resend(device.accountId, "another")).toBeNull();
      const [dead] = await sut.listDead(device.accountId, device.deviceId, 10);
      expect(dead?.id).toBe(first!.id);
      expect(await sut.listDead("another", device.deviceId, 10)).toEqual([]);

      expect(await resend(device.accountId)).toEqual(target());
      expect(await resend(device.accountId)).toBeNull(); // not dead any more
      const again = await claim();
      expect([again?.id, again?.attempts]).toEqual([first!.id, 1]);
    });

    it("a reconnection cancels only the older drops that nobody saw", async () => {
      const later = new Date(Date.now() + 30_000);
      const drop = (seq: number, notBefore: Date) =>
        delivery(seq, "onDisconnect", "device.disconnected", notBefore);
      await fanOut(0, 1, [drop(1, new Date())]);
      await claim("onDisconnect"); // this one is on its way
      await fanOut(1, 2, [drop(2, later)]);
      await fanOut(2, 4, [drop(4, later)], 3);

      const left = await prisma.webhook_delivery.findMany({
        where: { device_id: device.deviceId },
        orderBy: { event_seq: "asc" },
      });
      expect(left.map((row) => row.event_seq)).toEqual([1, 4]);
    });

    it("lists each URL with work at its oldest delivery's time, for the catch-up", async () => {
      const mine = async () =>
        // Other tests may leave work for other devices.
        (await sut.pendingTargets(100_000))
          .filter(({ target }) => target.deviceId === device.deviceId)
          .map(({ target, dueAt }) => [target.hook, dueAt.getTime()]);

      const [later, late, now] = [minutes(5), minutes(-7), minutes(0)];
      await fanOut(0, 4, [
        delivery(1, "onMessageStatus", "message.status", later),
        delivery(2, "onMessageStatus", "message.status", minutes(-9)),
        delivery(3, "onReceive", "message.received", late),
        delivery(4, "onSend", "message.sent", now),
      ]);
      // A URL waits for its oldest one, even when a later one is due.
      expect((await mine()).sort()).toEqual(
        [
          ["onMessageStatus", later.getTime()],
          ["onReceive", late.getTime()],
          ["onSend", now.getTime()],
        ].sort(),
      );

      expect(
        (await sut.pendingTargets(1, device.deviceId))[0]?.target.hook,
      ).toBe("onReceive");

      // Scoped to the device: only its URLs (what a failed relay re-asks).
      const scoped = await sut.pendingTargets(100_000, device.deviceId);
      expect(scoped.map(({ target }) => target.hook).sort()).toEqual(
        ["onMessageStatus", "onReceive", "onSend"].sort(),
      );
      expect(
        scoped.every(({ target }) => target.deviceId === device.deviceId),
      ).toBe(true);
      expect(await sut.pendingTargets(100_000, "no-such-device")).toEqual([]);

      const claimed = await claim("onReceive");
      await sut.markDelivered(claimed!, 200);
      expect((await mine()).map(([hook]) => hook)).not.toContain("onReceive");
    });

    it("lists the streams with events not relayed yet", async () => {
      const pending = async () =>
        (await sut.pendingStreams(100_000)).includes(device.deviceId);
      await prisma.device_event_stream.update({
        where: { device_id: device.deviceId },
        data: { last_seq: 2, relayed_seq: 0 },
      });
      expect(await pending()).toBe(true);
      await fanOut(0, 2);
      expect(await pending()).toBe(false);
    });

    it("purges what is old", async () => {
      await fanOut(0, 2, [delivery(1), delivery(2)]);
      await prisma.webhook_delivery.updateMany({
        where: { device_id: device.deviceId, event_seq: 1 },
        data: { created_at: new Date("2000-01-01") },
      });
      expect(await sut.purge(new Date("2000-01-02"))).toBeGreaterThanOrEqual(1);
      expect(
        await prisma.delivery_attempt.findFirst({
          where: {
            destination_id: device.deviceId,
            outcome: "expired",
            attempt: 0,
          },
        }),
      ).toBeTruthy();
      expect(await claimedSeq()).toBe(2);
    });
  },
);
