import { pathOnly } from "./path-only";

describe("pathOnly", () => {
  it("drops the query string", () => {
    expect(pathOnly("/api/devices?search=Ana")).toBe("/api/devices");
  });

  it("hides a token pasted into the URL together with its header", () => {
    expect(
      pathOnly("/api/mcp%20Authorization:%20Bearer%20pgo_0123456789abcdef"),
    ).toBe("/api/mcp%20Authorization:%20Bearer%20[REDACTED]");
  });

  it("hides the token of an unsubscribe link, keeping the route", () => {
    expect(
      pathOnly(
        "/api/email/unsubscribe/v1.6f1c1d2e-8a4b-4c3d-9e2f-0a1b2c3d4e5f.abcDEF_-123?x=1",
      ),
    ).toBe("/api/email/unsubscribe/[REDACTED]");
    expect(pathOnly("/api/email/campaigns/c-1")).toBe(
      "/api/email/campaigns/c-1",
    );
  });
});
