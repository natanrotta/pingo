import { AI_ACTION_KINDS } from "@pingo/shared-types";
import {
  ACCOUNT,
  actionTextKeys,
  type ChannelsWorld,
  channelsWorld,
  dataOf,
  textOf,
} from "@modules/public-api/test/channels-actions-harness";
import { ErrorCodes } from "@shared/error/error-codes";
import { CHANNELS_ACTIONS } from "./channels.action";

const instances = vi.hoisted(() => new Map<unknown, unknown>());

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (key: unknown) => instances.get(key) },
}));

const CHANNELS_KINDS = AI_ACTION_KINDS.filter(
  ({ group }) => group === "channels",
);
const HOOK = "https://hooks.example.com/in?token=abc";
const SECRETS = /secret-0000|sealed:|whsec_/;

interface Pending {
  status: string;
  actionId: string;
}

describe("CHANNELS_ACTIONS", () => {
  let world: ChannelsWorld;
  const call = (name: string, args: unknown) =>
    world.call(CHANNELS_ACTIONS, name, args);
  const webhooksOf = async (id: string) =>
    (await world.devices.findAny(ACCOUNT, id))?.webhooks;

  beforeEach(async () => {
    world = await channelsWorld(instances);
  });

  it("are the tools the catalog names for the channels", () => {
    expect(CHANNELS_ACTIONS.map(({ name }) => name).sort()).toEqual(
      CHANNELS_KINDS.flatMap(({ tools }) => [...tools]).sort(),
    );
  });

  it("have every text in the three languages, with the same keys", () => {
    const keys = actionTextKeys("pt-BR", ["channels"]);
    expect(keys.length).toBeGreaterThan(15);
    expect(actionTextKeys("en", ["channels"])).toEqual(keys);
    expect(actionTextKeys("es", ["channels"])).toEqual(keys);
  });

  describe("templates_sync", () => {
    it("imports the templates of every official device directly", async () => {
      world.seedOfficial();
      const answer = dataOf<{ sync: { status: string } }>(
        await call("templates_sync", { reason: "Modelo novo aprovado" }),
      );

      expect(answer.sync).toMatchObject({ status: "DONE", savedTemplates: 3 });
      expect(world.imports.import.mock.calls).toEqual([["official-account-1"]]);
      expect(world.lastAction()).toMatchObject({
        kind: "sync_wa_templates",
        status: "executed",
        mode: "direct",
        title: "Sincronizar modelos do WhatsApp",
        summary: "Todos os dispositivos oficiais",
        targetType: null,
      });
    });

    it("names the official device it is asked for, and refuses another type", async () => {
      const official = world.seedOfficial({ name: "Vendas" });
      const unofficial = world.seedDevice();

      await call("templates_sync", { deviceId: official.id });
      expect(world.lastAction()).toMatchObject({
        status: "executed",
        targetType: "device",
        targetLabel: "Vendas",
      });
      await expect(
        call("templates_sync", { deviceId: unofficial.id }),
      ).rejects.toMatchObject({ code: ErrorCodes.DEVICE_TYPE_MISMATCH });
      await expect(
        call("templates_sync", {
          deviceId: "3f1c2f0e-0000-4000-8000-000000000001",
        }),
      ).rejects.toMatchObject({ code: ErrorCodes.DEVICE_NOT_FOUND });
      expect(world.ai.actions.rows).toHaveLength(1);
    });

    it("waits for the user or is refused when the policy says so", async () => {
      world.seedOfficial();
      world.policy({ sync_wa_templates: "approval" });
      const asked = dataOf<Pending>(await call("templates_sync", {}));
      expect(asked.status).toBe("pending_approval");
      expect(world.imports.import).not.toHaveBeenCalled();
      await world.approve(CHANNELS_ACTIONS, asked.actionId);
      expect(world.imports.import).toHaveBeenCalledTimes(1);

      world.policy({ sync_wa_templates: "blocked" });
      await expect(call("templates_sync", {})).rejects.toMatchObject({
        code: ErrorCodes.AGENT_ACTION_BLOCKED,
      });
      expect(world.lastAction()).toMatchObject({ status: "blocked" });
      expect(world.imports.import).toHaveBeenCalledTimes(1);
    });
  });

  describe("devices_disconnect", () => {
    it.each(["approval", "direct"] as const)(
      "never runs without a yes, even with the policy %s",
      async (mode) => {
        world.policy({ disconnect_device: mode });
        const device = world.seedDevice();
        const asked = dataOf<Pending>(
          await call("devices_disconnect", { deviceId: device.id }),
        );

        expect(asked.status).toBe("pending_approval");
        expect(world.gateway.calls).toEqual([]);
        expect(world.lastAction()).toMatchObject({
          kind: "disconnect_device",
          status: "pending",
          mode: "approval",
          title: "Desconectar dispositivo",
          targetType: "device",
          targetLabel: "Recepção",
        });
        expect(JSON.stringify(world.lastAction()?.body)).toContain(
          "5548991023381",
        );

        await expect(
          world.approve(CHANNELS_ACTIONS, asked.actionId),
        ).resolves.toEqual({ id: device.id, status: "CONNECTED" });
        expect(world.gateway.calls).toEqual([`pause:${device.id}`]);
      },
    );

    it("is refused when blocked, for another type and for a device that is gone", async () => {
      const device = world.seedDevice();
      const official = world.seedOfficial();
      const asked = dataOf<Pending>(
        await call("devices_disconnect", { deviceId: device.id }),
      );

      await expect(
        call("devices_disconnect", { deviceId: official.id }),
      ).rejects.toMatchObject({ code: ErrorCodes.DEVICE_TYPE_MISMATCH });
      await world.devices.delete(ACCOUNT, device.id);
      await expect(
        world.approve(CHANNELS_ACTIONS, asked.actionId),
      ).rejects.toMatchObject({ code: ErrorCodes.DEVICE_NOT_FOUND });

      world.policy({ disconnect_device: "blocked" });
      const other = world.seedDevice({ name: "Outro" });
      await expect(
        call("devices_disconnect", { deviceId: other.id }),
      ).rejects.toMatchObject({ code: ErrorCodes.AGENT_ACTION_BLOCKED });
      expect(world.gateway.calls).toEqual([]);
      expect(world.ai.actions.rows.map(({ status }) => status)).toEqual([
        "pending",
        "blocked",
      ]);
    });
  });

  describe("devices_update_webhooks", () => {
    it.each(["approval", "direct"] as const)(
      "changes nothing without a yes, even with the policy %s",
      async (mode) => {
        world.policy({ webhooks: mode });
        const device = world.seedDevice({
          sealedReceiveSecret: "sealed:receive:whsec_old",
        });
        await world.devices.updateWebhooks(ACCOUNT, device.id, {
          onSend: "https://old.example.com/out",
        });
        const answer = await call("devices_update_webhooks", {
          deviceId: device.id,
          onReceive: HOOK,
          onSend: null,
          waiting: { maxChats: 5 },
        });
        const asked = dataOf<Pending>(answer);

        expect(asked.status).toBe("pending_approval");
        expect(await webhooksOf(device.id)).toMatchObject({
          onReceive: null,
          onSend: "https://old.example.com/out",
        });
        expect(world.lastAction()).toMatchObject({
          kind: "webhooks",
          status: "pending",
          mode: "approval",
          title: "Alterar webhooks",
          targetType: "device",
        });
        // The person approving sees what changes, from what to what.
        expect(world.lastAction()?.body?.blocks).toEqual([
          {
            type: "fields",
            items: [
              { label: "Dispositivo", value: "Recepção" },
              { label: "Ao receber mensagem", value: `(sem URL) → ${HOOK}` },
              {
                label: "Ao enviar mensagem",
                value: "https://old.example.com/out → (sem URL)",
              },
              { label: "Avisar a partir de (chats)", value: "10 → 5" },
            ],
          },
        ]);

        const result = await world.approve(CHANNELS_ACTIONS, asked.actionId);
        expect(result).toEqual({
          deviceId: device.id,
          changed: ["onReceive", "onSend", "waiting"],
        });
        expect(await webhooksOf(device.id)).toMatchObject({
          onReceive: HOOK,
          onSend: null,
        });
        expect(
          (await world.devices.findAny(ACCOUNT, device.id))?.waiting,
        ).toMatchObject({ maxChats: 5, maxWaitMinutes: 15 });
        // No secret, in what the agent reads or in what the history keeps.
        expect(
          textOf(answer) +
            JSON.stringify(result) +
            JSON.stringify(world.ai.actions.rows),
        ).not.toMatch(SECRETS);
        // The log names who changed it and which hooks, never a URL.
        expect(world.logger.info).toHaveBeenCalledWith(
          {
            accountId: ACCOUNT,
            userId: `agent:${world.agent.id}`,
            deviceId: device.id,
            changed: ["onReceive", "onSend", "waiting"],
          },
          "device webhooks changed",
        );
      },
    );

    it("refuses a URL the dashboard refuses, a secret and an empty change", async () => {
      const device = world.seedDevice();
      const refused: object[] = [
        { onReceive: "http://hooks.example.com/in" },
        { onReceive: "https://hooks.example.com:25/in" },
        { onReceive: "not a url" },
        { onReceive: HOOK, onReceiveSecret: `whsec_${"A".repeat(32)}` },
        { waiting: { maxChats: 0 } },
        {},
      ];
      for (const changes of refused) {
        await expect(
          call("devices_update_webhooks", { deviceId: device.id, ...changes }),
        ).rejects.toMatchObject({ name: "ZodError" });
      }
      expect(world.ai.actions.rows).toHaveLength(0);
    });

    it("fails the approved change of a hook the device's type does not have", async () => {
      const official = world.seedOfficial();
      const asked = dataOf<Pending>(
        await call("devices_update_webhooks", {
          deviceId: official.id,
          onConnect: HOOK,
        }),
      );

      await expect(
        world.approve(CHANNELS_ACTIONS, asked.actionId),
      ).rejects.toMatchObject({ code: ErrorCodes.WEBHOOK_NOT_AVAILABLE });
      expect(await webhooksOf(official.id)).toMatchObject({ onConnect: null });
    });

    it("is refused and recorded when the policy blocks it", async () => {
      world.policy({ webhooks: "blocked" });
      const device = world.seedDevice();

      await expect(
        call("devices_update_webhooks", {
          deviceId: device.id,
          onReceive: HOOK,
        }),
      ).rejects.toMatchObject({ code: ErrorCodes.AGENT_ACTION_BLOCKED });
      expect(world.lastAction()).toMatchObject({ status: "blocked" });
      expect(await webhooksOf(device.id)).toMatchObject({ onReceive: null });
    });
  });
});
