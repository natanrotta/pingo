import type { Request, Response } from "express";
import type { PlatformFeature } from "@pingo/shared-types";
import { ForbiddenError } from "@shared/error";
import { channelPermissions } from "./channel-permissions";

function check(
  method: string,
  url: string,
  features: PlatformFeature[],
  role = "USER",
) {
  const req = {
    method,
    url,
    headers: {},
    auth: { active: { features, role } },
  } as unknown as Request;
  return new Promise<unknown>((resolve) =>
    channelPermissions(req, {} as Response, resolve),
  );
}
describe("channel operation permissions", () => {
  it.each([
    ["GET", "/devices/a/qr"],
    ["POST", "/official/signup/numbers"],
    ["PATCH", "/instagram/devices/a/credentials"],
    ["DELETE", "/official/devices/a"],
    ["POST", "/history-syncs/a/cancel"],
  ])("reserves %s %s for device administrators", async (method, url) => {
    const keys: PlatformFeature[] = [
      "DEVICES",
      "WHATSAPP_QR",
      "INSTAGRAM",
      "WHATSAPP_OFFICIAL",
    ];
    expect(await check(method, url, keys)).toBeInstanceOf(ForbiddenError);
    expect(await check(method, url, keys, "ADMIN")).toBeUndefined();
  });
  it("keeps comments and delivery history behind their own grants", async () => {
    const path = "/instagram/devices/a/interactions/by-ids";
    expect(await check("POST", path, ["INBOX"])).toBeInstanceOf(ForbiddenError);
    expect(
      await check("POST", path, ["INSTAGRAM_INTERACTIONS"]),
    ).toBeInstanceOf(ForbiddenError);
    expect(
      await check("POST", path, ["INBOX", "INSTAGRAM_INTERACTIONS"]),
    ).toBeUndefined();
    expect(
      await check("GET", "/devices/a/webhook-deliveries", ["DEVICES"], "ADMIN"),
    ).toBeInstanceOf(ForbiddenError);
  });
});
