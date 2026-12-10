import { hashOAuthSecret } from "@modules/oauth/application/service/oauth-token.generator";
import {
  ACCOUNT_ID,
  CHALLENGE,
  makeOAuthHarness,
  MCP_URL,
  REDIRECT_URI,
  USER_ID,
} from "@modules/oauth/test/oauth-harness";
import { ErrorCodes } from "@shared/error/error-codes";

describe("DecideConsentUseCase", () => {
  let harness: ReturnType<typeof makeOAuthHarness>;
  let clientId: string;
  let agentId: string;

  beforeEach(async () => {
    vi.useFakeTimers({ now: new Date("2026-12-08T10:00:00.000Z") });
    harness = makeOAuthHarness();
    clientId = await harness.registerClient();
    agentId = harness.agents.seed({ accountId: ACCOUNT_ID, key: "sdr-bot" }).id;
  });
  afterEach(() => vi.useRealTimers());

  const decide = (
    decision: "approve" | "deny",
    chosen: string | null = agentId,
    overrides = {},
  ) =>
    harness.decide.execute({
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      params: harness.params(clientId, overrides),
      decision,
      agentId: chosen ?? undefined,
    });

  it("a yes sends the client a code, with its state and who issued it", async () => {
    const target = new URL((await decide("approve")).redirectUrl);

    expect(`${target.origin}${target.pathname}`).toBe(REDIRECT_URI);
    expect(target.searchParams.get("state")).toBe("xyz");
    expect(target.searchParams.get("iss")).toBe("https://api.test");
    const code = target.searchParams.get("code")!;
    expect(code).toMatch(/^pgc_[A-Za-z0-9_-]{43}$/);

    // Only the hash is kept, bound to everything the user approved.
    const [stored] = [...harness.grants.codes.values()];
    expect(stored).toMatchObject({
      codeHash: hashOAuthSecret(code),
      accountId: ACCOUNT_ID,
      userId: USER_ID,
      agentId,
      redirectUri: REDIRECT_URI,
      codeChallenge: CHALLENGE,
      resource: MCP_URL,
      expiresAt: new Date("2026-12-08T10:01:00.000Z"),
    });
    expect(JSON.stringify(stored)).not.toContain(code);
  });

  it("creates no authorization yet: that is the exchange of the code", async () => {
    await decide("approve");
    expect(await harness.list.execute(ACCOUNT_ID)).toEqual([]);
  });

  it("a no sends the client access_denied and makes no code", async () => {
    const target = new URL((await decide("deny", null)).redirectUrl);
    expect(`${target.origin}${target.pathname}`).toBe(REDIRECT_URI);
    expect(Object.fromEntries(target.searchParams)).toEqual({
      error: "access_denied",
      state: "xyz",
      iss: "https://api.test",
    });
    expect(harness.grants.codes.size).toBe(0);
  });

  it("keeps the query a redirect URI already had", async () => {
    clientId = await harness.registerClient([
      "https://client.example/callback?tenant=7",
    ]);
    const target = new URL(
      (
        await decide("approve", agentId, {
          redirect_uri: "https://client.example/callback?tenant=7",
        })
      ).redirectUrl,
    );
    expect(target.searchParams.get("tenant")).toBe("7");
    expect(target.searchParams.has("code")).toBe(true);
  });

  it.each([
    [
      "an agent of another account",
      () => harness.agents.seed({ accountId: "account-2" }).id,
    ],
    [
      "an agent that is turned off",
      () => harness.agents.seed({ accountId: ACCOUNT_ID, active: false }).id,
    ],
    [
      "an agent that was deleted",
      () => {
        const { id } = harness.agents.seed({ accountId: ACCOUNT_ID });
        void harness.agents.softDelete(ACCOUNT_ID, id);
        return id;
      },
    ],
    ["no agent", () => null],
  ])("refuses to approve as %s", async (_, pick) => {
    await expect(decide("approve", pick())).rejects.toMatchObject({
      code: ErrorCodes.OAUTH_AGENT_UNAVAILABLE,
      statusCode: 409,
    });
    expect(harness.grants.codes.size).toBe(0);
  });

  describe("at an agent's own MCP URL", () => {
    const resource = `${MCP_URL}/a/sdr-bot`;

    it("approves as that agent", async () => {
      await decide("approve", agentId, { resource });
      expect([...harness.grants.codes.values()][0]).toMatchObject({
        agentId,
        resource,
      });
    });

    it("refuses any other agent", async () => {
      const other = harness.agents.seed({
        accountId: ACCOUNT_ID,
        key: "other",
      });
      await expect(
        decide("approve", other.id, { resource }),
      ).rejects.toMatchObject({ code: ErrorCodes.OAUTH_AGENT_UNAVAILABLE });
    });
  });

  it.each([
    [{ client_id: "mcp_nobody" }, ErrorCodes.OAUTH_CLIENT_INVALID],
    [
      { redirect_uri: "https://evil.example/callback" },
      ErrorCodes.OAUTH_REDIRECT_URI_INVALID,
    ],
    [{ code_challenge: undefined }, ErrorCodes.OAUTH_REQUEST_INVALID],
    [
      { resource: "https://evil.example/api/mcp" },
      ErrorCodes.OAUTH_REQUEST_INVALID,
    ],
  ])(
    "checks the request again, whatever the screen showed: %j",
    async (overrides, code) => {
      for (const decision of ["approve", "deny"] as const) {
        await expect(
          decide(decision, agentId, overrides),
        ).rejects.toMatchObject({ code });
      }
      expect(harness.grants.codes.size).toBe(0);
    },
  );
});
