import { makeOAuthHarness } from "@modules/oauth/test/oauth-harness";

describe("RegisterClientUseCase", () => {
  let harness: ReturnType<typeof makeOAuthHarness>;

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-08T10:00:00.000Z") });
    harness = makeOAuthHarness();
  });
  afterEach(() => vi.useRealTimers());

  it("registers a public client: an id, and never a secret", async () => {
    const response = await harness.register.execute({
      client_name: "Claude",
      redirect_uris: ["https://claude.ai/cb", "http://localhost/cb"],
      client_uri: "https://claude.ai",
      token_endpoint_auth_method: "none",
    });

    expect(response).toEqual({
      client_id: expect.stringMatching(/^mcp_[0-9a-f]{32}$/) as string,
      client_id_issued_at: Date.parse("2026-12-08T10:00:00.000Z") / 1000,
      client_name: "Claude",
      redirect_uris: ["https://claude.ai/cb", "http://localhost/cb"],
      client_uri: "https://claude.ai",
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    });
    expect(response).not.toHaveProperty("client_secret");
    expect(await harness.resolver.resolve(response.client_id)).toMatchObject({
      kind: "registered",
      name: "Claude",
    });
  });

  it.each([
    [{ redirect_uris: ["http://evil.example/cb"] }, "invalid_redirect_uri"],
    [{ redirect_uris: [] }, "invalid_redirect_uri"],
    [
      {
        redirect_uris: ["https://c.example/cb"],
        token_endpoint_auth_method: "client_secret_basic",
      },
      "invalid_client_metadata",
    ],
    [
      { redirect_uris: ["https://c.example/cb"], grant_types: ["implicit"] },
      "invalid_client_metadata",
    ],
    ["not an object", "invalid_client_metadata"],
  ])("refuses %j with %s", async (body, error) => {
    await expect(harness.register.execute(body)).rejects.toMatchObject({
      error,
      statusCode: 400,
    });
    expect(harness.clients.rows.size).toBe(0);
  });

  it("forgets the clients nobody authorized in a month, and keeps the ones in use", async () => {
    const agent = harness.agents.seed({ accountId: "account-1" });
    const { clientId: used } = await harness.connect(agent.id);
    const unused = await harness.registerClient();

    vi.advanceTimersByTime(31 * 24 * 60 * 60 * 1000);
    const fresh = await harness.registerClient();

    expect([...harness.clients.rows.keys()].sort()).toEqual(
      [used, fresh].sort(),
    );
    expect(harness.clients.rows.has(unused)).toBe(false);
  });
});
