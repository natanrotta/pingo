import {
  CHALLENGE,
  makeOAuthHarness,
  MCP_URL,
  REDIRECT_URI,
} from "@modules/oauth/test/oauth-harness";

describe("StartAuthorizationUseCase", () => {
  let harness: ReturnType<typeof makeOAuthHarness>;
  let clientId: string;

  beforeEach(async () => {
    harness = makeOAuthHarness();
    clientId = await harness.registerClient();
  });

  const start = async (overrides = {}) =>
    new URL(await harness.start.execute(harness.params(clientId, overrides)));

  it("sends a valid request to the consent screen, with the same parameters", async () => {
    const target = await start();
    expect(`${target.origin}${target.pathname}`).toBe(
      "https://app.test/oauth/consent",
    );
    expect(Object.fromEntries(target.searchParams)).toEqual({
      response_type: "code",
      client_id: clientId,
      redirect_uri: REDIRECT_URI,
      state: "xyz",
      code_challenge: CHALLENGE,
      code_challenge_method: "S256",
      resource: MCP_URL,
    });
  });

  it.each([
    ["an unknown client", { client_id: "mcp_nobody" }, "OAUTH_CLIENT_INVALID"],
    ["no client", { client_id: undefined }, "OAUTH_CLIENT_INVALID"],
    [
      "a redirect URI the client did not register",
      { redirect_uri: "https://evil.example/callback" },
      "OAUTH_REDIRECT_URI_INVALID",
    ],
    [
      "a redirect URI that only starts like the registered one",
      { redirect_uri: `${REDIRECT_URI}/../../evil` },
      "OAUTH_REDIRECT_URI_INVALID",
    ],
    [
      "no redirect URI",
      { redirect_uri: undefined },
      "OAUTH_REDIRECT_URI_INVALID",
    ],
  ])(
    "never sends the browser to the address of %s: the consent screen shows the error",
    async (_, overrides, code) => {
      const target = await start(overrides);
      expect(target.origin).toBe("https://app.test");
      expect(target.pathname).toBe("/oauth/consent");
      expect(Object.fromEntries(target.searchParams)).toEqual({ error: code });
    },
  );

  it.each([
    [
      "the implicit grant",
      { response_type: "token" },
      "unsupported_response_type",
    ],
    ["no PKCE", { code_challenge: undefined }, "invalid_request"],
    [
      "the plain PKCE method",
      { code_challenge_method: "plain" },
      "invalid_request",
    ],
    [
      "no PKCE method (plain by default)",
      { code_challenge_method: undefined },
      "invalid_request",
    ],
    [
      "a challenge that is no SHA-256",
      { code_challenge: "abc" },
      "invalid_request",
    ],
    ["no resource", { resource: undefined }, "invalid_target"],
    [
      "a resource that is another server",
      { resource: "https://evil.example/api/mcp" },
      "invalid_target",
    ],
    [
      "the REST API as resource",
      { resource: "https://api.test/api/v1" },
      "invalid_target",
    ],
  ])(
    "tells a known client about %s at its own redirect URI",
    async (_, overrides, error) => {
      const target = await start(overrides);
      expect(`${target.origin}${target.pathname}`).toBe(REDIRECT_URI);
      expect(target.searchParams.get("error")).toBe(error);
      expect(target.searchParams.get("state")).toBe("xyz");
      expect(target.searchParams.get("iss")).toBe("https://api.test");
      expect(target.searchParams.has("code")).toBe(false);
    },
  );
});
