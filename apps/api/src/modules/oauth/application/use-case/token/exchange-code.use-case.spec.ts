import { hashOAuthSecret } from "@modules/oauth/application/service/oauth-token.generator";
import {
  ACCOUNT_ID,
  makeOAuthHarness,
  MCP_URL,
  REDIRECT_URI,
  VERIFIER,
} from "@modules/oauth/test/oauth-harness";

describe("ExchangeCodeUseCase", () => {
  let harness: ReturnType<typeof makeOAuthHarness>;
  let clientId: string;
  let agentId: string;
  let code: string;

  beforeEach(async () => {
    vi.useFakeTimers({ now: new Date("2026-12-08T10:00:00.000Z") });
    harness = makeOAuthHarness();
    clientId = await harness.registerClient();
    agentId = harness.agents.seed({ accountId: ACCOUNT_ID }).id;
    code = await harness.approve(clientId, agentId);
  });
  afterEach(() => vi.useRealTimers());

  const exchange = (overrides = {}) =>
    harness.exchange.execute({
      grant_type: "authorization_code",
      code,
      client_id: clientId,
      code_verifier: VERIFIER,
      redirect_uri: REDIRECT_URI,
      resource: MCP_URL,
      ...overrides,
    });

  const invalidGrant = { error: "invalid_grant", statusCode: 400 };

  it("gives the client an access and a refresh token, and stores only their hashes", async () => {
    const tokens = await exchange();

    expect(tokens).toEqual({
      access_token: expect.stringMatching(/^pga_[A-Za-z0-9_-]{43}$/) as string,
      token_type: "Bearer",
      expires_in: 3600,
      refresh_token: expect.stringMatching(/^pgr_[A-Za-z0-9_-]{43}$/) as string,
      scope: "mcp",
    });
    expect(harness.grants.tokens.map(({ kind, hash }) => [kind, hash])).toEqual(
      [
        ["access", hashOAuthSecret(tokens.access_token)],
        ["refresh", hashOAuthSecret(tokens.refresh_token)],
      ],
    );
    expect(JSON.stringify(harness.grants.tokens)).not.toContain("pga_");
  });

  it("creates the authorization: one client, one agent, one MCP URL", async () => {
    await exchange();
    const [grant] = await harness.grants.list(ACCOUNT_ID);
    expect(grant).toMatchObject({ agentId, resource: MCP_URL, clientId });
    expect(await harness.list.execute(ACCOUNT_ID)).toHaveLength(1);
  });

  it("needs neither redirect_uri nor resource again, but refuses different ones", async () => {
    await expect(
      exchange({ redirect_uri: "https://evil.example/callback" }),
    ).rejects.toMatchObject(invalidGrant);
    await expect(
      exchange({ resource: `${MCP_URL}/a/other` }),
    ).rejects.toMatchObject({ error: "invalid_target" });
    await expect(
      exchange({ redirect_uri: undefined, resource: undefined }),
    ).resolves.toMatchObject({ token_type: "Bearer" });
  });

  it.each([
    ["another verifier", { code_verifier: "w".repeat(64) }],
    ["the challenge sent as the verifier", { code_verifier: "x".repeat(43) }],
    ["a verifier too short to be one", { code_verifier: "short" }],
  ])("refuses the code with %s (PKCE)", async (_, overrides) => {
    await expect(exchange(overrides)).rejects.toMatchObject(invalidGrant);
    expect(harness.grants.tokens).toEqual([]);
  });

  it("refuses a code given to another client", async () => {
    const other = await harness.registerClient();
    await expect(exchange({ client_id: other })).rejects.toMatchObject(
      invalidGrant,
    );
  });

  it("refuses an unknown code, and one older than a minute", async () => {
    await expect(exchange({ code: "pgc_unknown" })).rejects.toMatchObject(
      invalidGrant,
    );
    vi.advanceTimersByTime(60 * 1000);
    await expect(exchange()).rejects.toMatchObject(invalidGrant);
    expect(harness.grants.tokens).toEqual([]);
  });

  it("a code shown twice is refused, and what its first exchange gave stops working", async () => {
    const tokens = await exchange();
    const agent = (await harness.agents.findById(ACCOUNT_ID, agentId))!;
    const use = () =>
      harness.authenticate.execute({
        token: tokens.access_token,
        resource: { url: MCP_URL, agentKey: null },
      });
    await expect(use()).resolves.toMatchObject({ agent: { id: agent.id } });

    await expect(exchange()).rejects.toMatchObject(invalidGrant);

    await expect(use()).rejects.toMatchObject({ statusCode: 401 });
    await expect(
      harness.refresh.execute({
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
        client_id: clientId,
      }),
    ).rejects.toMatchObject(invalidGrant);
    expect(await harness.list.execute(ACCOUNT_ID)).toEqual([]);
    expect(harness.logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ grantId: expect.any(String) as string }),
      "oauth code replayed: grant revoked",
    );
  });

  it("a used code shown again without its verifier revokes nothing", async () => {
    const tokens = await exchange();
    // Whoever saw the code in a log has no verifier.
    await expect(
      exchange({ code_verifier: "x".repeat(VERIFIER.length) }),
    ).rejects.toMatchObject(invalidGrant);

    await expect(
      harness.authenticate.execute({
        token: tokens.access_token,
        resource: { url: MCP_URL, agentKey: null },
      }),
    ).resolves.toMatchObject({ agent: { id: agentId } });
    expect(harness.logger.warn).not.toHaveBeenCalled();
  });

  it("of two exchanges at the same moment, one wins and the grant of the winner is revoked", async () => {
    const real = harness.grants.findCode.bind(harness.grants);
    // Both read the code before either used it.
    const before = await real(hashOAuthSecret(code));
    vi.spyOn(harness.grants, "findCode")
      .mockResolvedValueOnce(before)
      .mockResolvedValueOnce(before)
      .mockImplementation(real);

    const [first, second] = await Promise.allSettled([exchange(), exchange()]);

    expect(first.status).toBe("fulfilled");
    expect(second).toMatchObject({
      status: "rejected",
      reason: invalidGrant,
    });
    expect(await harness.list.execute(ACCOUNT_ID)).toEqual([]);
  });
});
