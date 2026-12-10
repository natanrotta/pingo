import {
  bearerAuthChallengeResponse,
  getOAuthProtectedResourceMetadataUrl,
  OAuthError,
  OAuthErrorCode,
} from "@modelcontextprotocol/server";
import {
  bearerChallenge,
  mcpResource,
  parseMcpResource,
  resourceMetadataUrl,
} from "./mcp-resource";

const API = "https://api.test";

describe("mcpResource", () => {
  it("is the MCP URL, with the agent's key when there is one", () => {
    expect(mcpResource(API, null)).toEqual({
      url: "https://api.test/api/mcp",
      agentKey: null,
    });
    expect(mcpResource(`${API}/`, "sdr-bot")).toEqual({
      url: "https://api.test/api/mcp/a/sdr-bot",
      agentKey: "sdr-bot",
    });
  });

  it("is nothing for a key no agent could have", () => {
    expect(mcpResource(API, "Not A Key")).toBeNull();
    expect(mcpResource(API, "../v1")).toBeNull();
  });
});

describe("parseMcpResource", () => {
  it.each([
    ["https://api.test/api/mcp", null],
    ["https://api.test/api/mcp/", null],
    ["https://API.test/api/mcp#frag", null],
    ["https://api.test/api/mcp/a/sdr-bot", "sdr-bot"],
    ["https://api.test/api/mcp/a/sdr-bot/", "sdr-bot"],
  ])("reads %s", (value, agentKey) => {
    expect(parseMcpResource(API, value)?.agentKey).toBe(agentKey);
    expect(parseMcpResource(API, value)?.url).toBe(
      mcpResource(API, agentKey)!.url,
    );
  });

  it.each([
    ["another origin", "https://evil.example/api/mcp"],
    ["http", "http://api.test/api/mcp"],
    ["another port", "https://api.test:8443/api/mcp"],
    ["the REST API", "https://api.test/api/v1"],
    ["the origin alone", "https://api.test"],
    ["a longer path", "https://api.test/api/mcp/a/sdr-bot/x"],
    ["a key no agent could have", "https://api.test/api/mcp/a/Bad_Key"],
    ["a query string", "https://api.test/api/mcp?x=1"],
    ["credentials", "https://u:p@api.test/api/mcp"],
    ["not a URL", "mcp"],
  ])("refuses %s", (_, value) => {
    expect(parseMcpResource(API, value)).toBeNull();
  });
});

describe("the 401 challenge", () => {
  it.each([null, "sdr-bot"])(
    "points at the metadata URL the MCP SDK derives (agent %s)",
    (agentKey) => {
      const resource = mcpResource(API, agentKey)!;
      expect(resourceMetadataUrl(resource)).toBe(
        getOAuthProtectedResourceMetadataUrl(new URL(resource.url)),
      );
    },
  );

  it("is the header the MCP SDK itself sends for an invalid token", () => {
    const resource = mcpResource(API, "sdr-bot")!;
    const fromSdk = bearerAuthChallengeResponse(
      new OAuthError(OAuthErrorCode.InvalidToken, "Missing API token"),
      {
        requiredScopes: ["mcp"],
        resourceMetadataUrl: resourceMetadataUrl(resource),
      },
    );
    expect(fromSdk.status).toBe(401);
    expect(bearerChallenge(resource, "Missing API token")).toBe(
      fromSdk.headers.get("www-authenticate"),
    );
  });

  it("cannot be broken out of by its description", () => {
    expect(
      bearerChallenge(mcpResource(API, null)!, 'a", realm="x\\'),
    ).toContain('error_description="a, realm=x"');
  });
});
