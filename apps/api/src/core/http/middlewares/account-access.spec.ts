import type { Request, Response } from "express";
import type { PlatformFeature } from "@pingo/shared-types";
import { ForbiddenError } from "@shared/error";
import { requireFeature } from "./account-access";

describe("requireFeature", () => {
  const refused = (
    guard: ReturnType<typeof requireFeature>,
    active?: { role: "ADMIN" | "USER"; features: PlatformFeature[] },
  ): boolean => {
    const next = vi.fn();
    void guard({ auth: { active } } as Request, {} as Response, next);
    expect(next).toHaveBeenCalledTimes(1);
    return next.mock.calls[0]![0] instanceof ForbiddenError;
  };

  it("needs one of the modules", () => {
    const guard = requireFeature(["CONTACTS", "PIPELINE"]);
    expect(refused(guard, { role: "USER", features: ["PIPELINE"] })).toBe(
      false,
    );
    expect(refused(guard, { role: "ADMIN", features: ["TAGS"] })).toBe(true);
    expect(refused(guard)).toBe(true);
  });

  it("for the ADMINs, refuses a USER who has the module", () => {
    const guard = requireFeature("DEVICE_WEBHOOKS", true);
    const features: PlatformFeature[] = ["DEVICE_WEBHOOKS"];
    expect(refused(guard, { role: "USER", features })).toBe(true);
    expect(refused(guard, { role: "ADMIN", features })).toBe(false);
    expect(refused(guard, { role: "ADMIN", features: [] })).toBe(true);
  });
});
