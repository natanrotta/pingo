import {
  isAllowedRedirectUri,
  matchesRedirectUri,
  redirectHost,
} from "./redirect-uri";

describe("isAllowedRedirectUri", () => {
  it.each([
    "https://claude.ai/api/mcp/auth_callback",
    "https://client.example:8443/cb?x=1",
    "http://localhost:33418/callback",
    "http://127.0.0.1/callback",
    "http://[::1]:9999/cb",
  ])("accepts %s", (uri) => {
    expect(isAllowedRedirectUri(uri)).toBe(true);
  });

  it.each([
    ["plain http on a real host", "http://client.example/cb"],
    ["a host that only looks local", "http://localhost.evil.example/cb"],
    ["a script", "javascript:alert(1)"],
    ["a data URL", "data:text/html,<script>1</script>"],
    ["a custom scheme", "cursor://anysphere.cursor-mcp/oauth/callback"],
    ["a fragment", "https://client.example/cb#token"],
    ["credentials", "https://user:pass@client.example/cb"],
    ["not a URL", "client.example/cb"],
    ["nothing", ""],
    ["too long", `https://client.example/${"a".repeat(2000)}`],
  ])("refuses %s", (_, uri) => {
    expect(isAllowedRedirectUri(uri)).toBe(false);
  });
});

describe("matchesRedirectUri", () => {
  const registered = [
    "https://client.example/callback",
    "http://127.0.0.1/callback",
    "http://localhost:3000/cb?mode=mcp",
  ];

  it("matches a registered URI exactly", () => {
    expect(
      matchesRedirectUri("https://client.example/callback", registered),
    ).toBe(true);
  });

  it.each([
    "https://client.example/callback/",
    "https://client.example/callback?next=https://evil.example",
    "https://client.example/Callback",
    "https://client.example:444/callback",
    "https://client.example.evil.example/callback",
    "https://evil.example/callback",
  ])("refuses %s: nothing but the exact string", (uri) => {
    expect(matchesRedirectUri(uri, registered)).toBe(false);
  });

  it("lets a loopback URI use any port", () => {
    expect(
      matchesRedirectUri("http://127.0.0.1:51234/callback", registered),
    ).toBe(true);
    expect(
      matchesRedirectUri("http://localhost:9/cb?mode=mcp", registered),
    ).toBe(true);
  });

  it.each([
    ["another path", "http://127.0.0.1:51234/other"],
    ["another query", "http://localhost:9/cb?mode=x"],
    ["another loopback name", "http://localhost:51234/callback"],
    ["https", "https://127.0.0.1:51234/callback"],
  ])("a loopback URI with %s does not match", (_, uri) => {
    expect(matchesRedirectUri(uri, registered)).toBe(false);
  });

  it("never lends the port rule to a real host", () => {
    expect(
      matchesRedirectUri("https://client.example:8443/callback", registered),
    ).toBe(false);
  });
});

describe("redirectHost", () => {
  it("is the host with its port", () => {
    expect(redirectHost("http://localhost:3000/cb")).toBe("localhost:3000");
    expect(redirectHost("https://claude.ai/cb")).toBe("claude.ai");
    expect(redirectHost("nope")).toBe("");
  });
});
