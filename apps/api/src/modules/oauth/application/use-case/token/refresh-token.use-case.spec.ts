import {
  ACCOUNT_ID,
  makeOAuthHarness,
  MCP_URL,
} from "@modules/oauth/test/oauth-harness";

describe("RefreshTokenUseCase", () => {
  let harness: ReturnType<typeof makeOAuthHarness>;
  let clientId: string;
  let first: { access_token: string; refresh_token: string };

  const resource = { url: MCP_URL, agentKey: null };
  const invalidGrant = { error: "invalid_grant", statusCode: 400 };

  beforeEach(async () => {
    vi.useFakeTimers({ now: new Date("2026-12-08T10:00:00.000Z") });
    harness = makeOAuthHarness();
    const agent = harness.agents.seed({ accountId: ACCOUNT_ID });
    ({ clientId, tokens: first } = await harness.connect(agent.id));
  });
  afterEach(() => vi.useRealTimers());

  const refresh = (refreshToken: string, overrides = {}) =>
    harness.refresh.execute({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: clientId,
      ...overrides,
    });
  const works = (token: string) =>
    harness.authenticate.execute({ token, resource }).then(
      () => true,
      () => false,
    );

  it("rotates: a new pair, and the access token before it stops working", async () => {
    const second = await refresh(first.refresh_token);

    expect(second.access_token).not.toBe(first.access_token);
    expect(second.refresh_token).not.toBe(first.refresh_token);
    expect(second).toMatchObject({ token_type: "Bearer", expires_in: 3600 });
    expect(await works(second.access_token)).toBe(true);
    expect(await works(first.access_token)).toBe(false);
    // The same authorization: nothing new to list or to revoke.
    expect(await harness.list.execute(ACCOUNT_ID)).toHaveLength(1);
  });

  it("each refresh token works once, in a chain", async () => {
    const second = await refresh(first.refresh_token);
    const third = await refresh(second.refresh_token);
    expect(await works(third.access_token)).toBe(true);
  });

  it("a refresh token shown twice revokes the whole authorization", async () => {
    const second = await refresh(first.refresh_token);

    await expect(refresh(first.refresh_token)).rejects.toMatchObject(
      invalidGrant,
    );

    // The pair the real client holds is cut too: nobody can tell who is who.
    expect(await works(second.access_token)).toBe(false);
    await expect(refresh(second.refresh_token)).rejects.toMatchObject(
      invalidGrant,
    );
    expect(await harness.list.execute(ACCOUNT_ID)).toEqual([]);
    expect(harness.grants.tokens).toEqual([]);
    expect(harness.logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: ACCOUNT_ID }),
      "oauth refresh token reused: grant revoked",
    );
  });

  it("two uses at the same moment revoke it as well", async () => {
    vi.spyOn(harness.grants, "rotate").mockResolvedValueOnce(false);
    await expect(refresh(first.refresh_token)).rejects.toMatchObject(
      invalidGrant,
    );
    expect(await harness.list.execute(ACCOUNT_ID)).toEqual([]);
  });

  it("refuses an unknown token, an access token, and another client's use", async () => {
    await expect(refresh("pgr_unknown")).rejects.toMatchObject(invalidGrant);
    await expect(refresh(first.access_token)).rejects.toMatchObject(
      invalidGrant,
    );
    const other = await harness.registerClient();
    await expect(
      refresh(first.refresh_token, { client_id: other }),
    ).rejects.toMatchObject(invalidGrant);
    // None of those was a reuse: the authorization is still there.
    expect(await harness.list.execute(ACCOUNT_ID)).toHaveLength(1);
  });

  it("refuses a refresh token of a revoked authorization", async () => {
    const [grant] = await harness.list.execute(ACCOUNT_ID);
    await harness.revoke.execute({
      accountId: ACCOUNT_ID,
      userId: "user-1",
      grantId: grant!.id,
    });
    await expect(refresh(first.refresh_token)).rejects.toMatchObject(
      invalidGrant,
    );
  });

  it("expires 30 days after its last use, and each use starts the 30 days again", async () => {
    vi.advanceTimersByTime(29 * 24 * 60 * 60 * 1000);
    const second = await refresh(first.refresh_token);
    vi.advanceTimersByTime(29 * 24 * 60 * 60 * 1000);
    const third = await refresh(second.refresh_token);
    vi.advanceTimersByTime(30 * 24 * 60 * 60 * 1000);
    await expect(refresh(third.refresh_token)).rejects.toMatchObject(
      invalidGrant,
    );
  });

  it("never moves an authorization to another resource", async () => {
    await expect(
      refresh(first.refresh_token, { resource: `${MCP_URL}/a/other` }),
    ).rejects.toMatchObject({ error: "invalid_target" });
    await expect(
      refresh(first.refresh_token, { resource: MCP_URL }),
    ).resolves.toMatchObject({ scope: "mcp" });
  });
});
