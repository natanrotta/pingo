import { OAuthClient, type OAuthClientProps } from "./oauth-client.entity";

const make = (overrides: Partial<OAuthClientProps> = {}): OAuthClient =>
  new OAuthClient({
    id: "row-1",
    clientId: "mcp_abc",
    kind: "registered",
    name: "Claude",
    redirectUris: ["https://claude.ai/cb", "http://127.0.0.1/cb"],
    clientUri: "https://claude.ai",
    updatedAt: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  });

describe("OAuthClient", () => {
  it("allows only its own redirect URIs, a loopback one on any port", () => {
    const client = make();
    expect(client.allowsRedirect("https://claude.ai/cb")).toBe(true);
    expect(client.allowsRedirect("http://127.0.0.1:4567/cb")).toBe(true);
    expect(client.allowsRedirect("https://claude.ai/cb/")).toBe(false);
    expect(client.allowsRedirect("https://evil.example/cb")).toBe(false);
  });

  it("says who asks, with the host the user is sent back to", () => {
    expect(make().summary("http://127.0.0.1:4567/cb")).toEqual({
      name: "Claude",
      kind: "registered",
      uri: "https://claude.ai",
      redirectHost: "127.0.0.1:4567",
    });
  });

  it("a registered client never goes stale", () => {
    expect(make().isFresh(new Date("2030-01-01"))).toBe(true);
  });

  it("the copy of a metadata document is trusted for an hour", () => {
    const client = make({
      kind: "metadata_document",
      clientId: "https://claude.ai/meta.json",
    });
    expect(client.isFresh(new Date("2026-12-01T10:59:59.000Z"))).toBe(true);
    expect(client.isFresh(new Date("2026-12-01T11:00:00.000Z"))).toBe(false);
  });
});
