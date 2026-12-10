import {
  ACCOUNT_ID,
  makeOAuthHarness,
  MCP_URL,
  REDIRECT_URI,
} from "@modules/oauth/test/oauth-harness";
import { ErrorCodes } from "@shared/error/error-codes";

describe("PreviewConsentUseCase", () => {
  let harness: ReturnType<typeof makeOAuthHarness>;
  let clientId: string;

  beforeEach(async () => {
    harness = makeOAuthHarness();
    clientId = await harness.registerClient();
  });

  const preview = (overrides = {}, accountId = ACCOUNT_ID) =>
    harness.preview.execute({
      accountId,
      params: harness.params(clientId, overrides),
    });

  it("shows who asks, where the user goes back to, and the account's agents", async () => {
    const sdr = harness.agents.seed({ accountId: ACCOUNT_ID, key: "sdr-bot" });
    const off = harness.agents.seed({
      accountId: ACCOUNT_ID,
      key: "off-bot",
      active: false,
    });
    harness.agents.seed({ accountId: "account-2", key: "theirs" });

    expect(await preview()).toEqual({
      client: {
        name: "Claude",
        kind: "registered",
        uri: null,
        redirectHost: "client.example",
      },
      resource: MCP_URL,
      agents: [
        { id: sdr.id, key: "sdr-bot", name: "Agent", color: 0, active: true },
        { id: off.id, key: "off-bot", name: "Agent", color: 0, active: false },
      ],
      requestedAgentKey: null,
      lockedAgentId: null,
    });
  });

  it("a request for an agent's own URL is locked to that agent", async () => {
    const sdr = harness.agents.seed({ accountId: ACCOUNT_ID, key: "sdr-bot" });
    expect(await preview({ resource: `${MCP_URL}/a/sdr-bot` })).toMatchObject({
      resource: `${MCP_URL}/a/sdr-bot`,
      requestedAgentKey: "sdr-bot",
      lockedAgentId: sdr.id,
    });
  });

  it("an agent URL of another account's agent, or of none, locks to nobody", async () => {
    harness.agents.seed({ accountId: "account-2", key: "sdr-bot" });
    expect(await preview({ resource: `${MCP_URL}/a/sdr-bot` })).toMatchObject({
      requestedAgentKey: "sdr-bot",
      lockedAgentId: null,
    });
  });

  it.each([
    [{ client_id: "mcp_nobody" }, ErrorCodes.OAUTH_CLIENT_INVALID],
    [
      { redirect_uri: "https://evil.example/callback" },
      ErrorCodes.OAUTH_REDIRECT_URI_INVALID,
    ],
    [{ code_challenge_method: "plain" }, ErrorCodes.OAUTH_REQUEST_INVALID],
    [{ response_type: "token" }, ErrorCodes.OAUTH_REQUEST_INVALID],
    [{ resource: "https://evil.example/" }, ErrorCodes.OAUTH_REQUEST_INVALID],
  ])("shows nothing for a request with %j", async (overrides, code) => {
    await expect(preview(overrides)).rejects.toMatchObject({
      code,
      statusCode: 400,
    });
  });

  it("checks the redirect URI of the request, not just the client", async () => {
    expect(
      (await preview({ redirect_uri: REDIRECT_URI })).client,
    ).toMatchObject({ redirectHost: "client.example" });
  });
});
