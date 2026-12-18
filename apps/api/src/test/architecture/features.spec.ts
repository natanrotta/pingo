import {
  canReadFeatureOptions,
  effectiveFeatures,
  FEATURE_CATALOG,
  normalizeSeatFeatures,
  PLATFORM_FEATURES,
} from "@pingo/shared-types";

describe("account feature catalog", () => {
  const account = [
    "INBOX",
    "SCHEDULED_MESSAGES",
    "CONTACTS",
    "unknown",
    "INBOX",
  ];
  it("keeps parents before children, with only one level of nesting", () => {
    expect(PLATFORM_FEATURES).toHaveLength(18);
    for (const [index, key] of PLATFORM_FEATURES.entries()) {
      const { parent } = FEATURE_CATALOG[key];
      if (parent) {
        expect(PLATFORM_FEATURES.slice(0, index)).toContain(parent);
        expect(FEATURE_CATALOG[parent].parent).toBeNull();
      }
    }
  });
  it("inherits only active features of the current account", () => {
    expect(
      effectiveFeatures({ role: "ADMIN", account, membership: [] }),
    ).toEqual(["INBOX", "SCHEDULED_MESSAGES", "CONTACTS"]);
    expect(
      effectiveFeatures({
        role: "ADMIN",
        account: ["MCP"],
        membership: ["PUBLIC_API"],
      }),
    ).toEqual([]);
  });
  it("intersects before resolving dependencies", () => {
    expect(normalizeSeatFeatures(["MCP", "PUBLIC_API", "MCP"])).toEqual([
      "PUBLIC_API",
      "MCP",
    ]);
    expect(
      effectiveFeatures({
        role: "USER",
        account,
        membership: ["SCHEDULED_MESSAGES", "TAGS"],
      }),
    ).toEqual([]);
  });
  it("limits picker exceptions to resources present in the account", () => {
    const access = { role: "USER" as const, account, membership: ["INBOX"] };
    expect(canReadFeatureOptions(access, "CONTACTS")).toBe(true);
    expect(effectiveFeatures(access)).toEqual(["INBOX"]);
    expect(
      canReadFeatureOptions({ ...access, account: ["INBOX"] }, "CONTACTS"),
    ).toBe(false);
  });
});
