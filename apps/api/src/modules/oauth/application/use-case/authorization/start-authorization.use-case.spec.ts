import { ErrorCodes } from "@shared/error/error-codes";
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
    ["the implicit grant", { response_type: "token" }],
    ["no PKCE", { code_challenge: undefined }],
    ["the plain PKCE method", { code_challenge_method: "plain" }],
    ["no PKCE method (plain by default)", { code_challenge_method: undefined }],
    ["a challenge that is no SHA-256", { code_challenge: "abc" }],
    ["no resource", { resource: undefined }],
    [
      "a resource that is another server",
      { resource: "https://evil.example/api/mcp" },
    ],
    ["the REST API as resource", { resource: "https://api.test/api/v1" }],
  ])(
    "shows %s on the consent screen, and never sends the browser to the client's address",
    async (_, overrides) => {
      // A client anyone registered must not turn this origin into a redirect.
      const target = await start(overrides);
      expect(`${target.origin}${target.pathname}`).toBe(
        "https://app.test/oauth/consent",
      );
      expect(target.searchParams.get("error")).toBe(
        ErrorCodes.OAUTH_REQUEST_INVALID,
      );
      expect(target.searchParams.has("redirect_uri")).toBe(false);
    },
  );
});
