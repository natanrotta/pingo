import { McpResource } from "@modules/oauth/domain/value-object/mcp-resource";
import {
  ACCOUNT_ID,
  makeOAuthHarness,
  MCP_URL,
} from "@modules/oauth/test/oauth-harness";
import { ErrorCodes } from "@shared/error/error-codes";

describe("AuthenticateAccessTokenUseCase", () => {
  let harness: ReturnType<typeof makeOAuthHarness>;
  let agentId: string;
  let token: string;

  const base = { url: MCP_URL, agentKey: null };
  const agentUrl = (key: string) => ({
    url: `${MCP_URL}/a/${key}`,
    agentKey: key,
  });
  const invalid = { statusCode: 401, code: ErrorCodes.API_TOKEN_INVALID };

  beforeEach(async () => {
    vi.useFakeTimers({ now: new Date("2026-12-08T10:00:00.000Z") });
    harness = makeOAuthHarness();
    agentId = harness.agents.seed({ accountId: ACCOUNT_ID, key: "sdr-bot" }).id;
    token = (await harness.connect(agentId)).tokens.access_token;
  });
  afterEach(() => vi.useRealTimers());

  const use = (resource: McpResource = base, value = token) =>
    harness.authenticate.execute({ token: value, resource });

  it("is the account and the one agent of the authorization", async () => {
    const access = await use();
    expect(access).toMatchObject({
      accountId: ACCOUNT_ID,
      agent: { id: agentId, key: "sdr-bot" },
    });
    expect(access.grantId).toBe((await harness.grants.list(ACCOUNT_ID))[0]!.id);
  });

  it("refuses an unknown token, a refresh token, and one that expired", async () => {
    await expect(use(base, "pga_unknown")).rejects.toMatchObject(invalid);
    const refresh = (await harness.connect(agentId)).tokens.refresh_token;
    await expect(use(base, refresh)).rejects.toMatchObject(invalid);

    vi.advanceTimersByTime(60 * 60 * 1000 - 1);
    await expect(use()).resolves.toBeDefined();
    vi.advanceTimersByTime(1);
    await expect(use()).rejects.toMatchObject(invalid);
  });

  describe("audience (RFC 8707)", () => {
    it("a token for the MCP URL with no agent is refused at an agent's URL, its own agent's too", async () => {
      await expect(use(agentUrl("sdr-bot"))).rejects.toMatchObject(invalid);
      await expect(use(agentUrl("other"))).rejects.toMatchObject(invalid);
    });

    it("a token for an agent's URL works there and nowhere else", async () => {
      harness.agents.seed({ accountId: ACCOUNT_ID, key: "other" });
      const bound = (
        await harness.connect(agentId, { resource: agentUrl("sdr-bot").url })
      ).tokens.access_token;

      await expect(use(agentUrl("sdr-bot"), bound)).resolves.toMatchObject({
        agent: { id: agentId },
      });
      await expect(use(agentUrl("other"), bound)).rejects.toMatchObject(
        invalid,
      );
      await expect(use(base, bound)).rejects.toMatchObject(invalid);
    });
  });

  it("is refused at once after the authorization is revoked", async () => {
    const [grant] = await harness.list.execute(ACCOUNT_ID);
    await harness.revoke.execute({
      accountId: ACCOUNT_ID,
      userId: "user-1",
      grantId: grant!.id,
    });
    await expect(use()).rejects.toMatchObject(invalid);
  });

  it("is refused once the account is deleted", async () => {
    harness.grants.deletedAccounts.add(ACCOUNT_ID);
    await expect(use()).rejects.toMatchObject(invalid);
  });

  it("does nothing for an agent that was turned off", async () => {
    await harness.agents.update(ACCOUNT_ID, agentId, { active: false });
    await expect(use()).rejects.toMatchObject({
      statusCode: 403,
      code: ErrorCodes.AGENT_INACTIVE,
    });
    await harness.agents.update(ACCOUNT_ID, agentId, { active: true });
    await expect(use()).resolves.toBeDefined();
  });

  it("does nothing for an agent that was deleted, even if another one takes its key", async () => {
    const bound = (
      await harness.connect(agentId, { resource: agentUrl("sdr-bot").url })
    ).tokens.access_token;
    await harness.agents.softDelete(ACCOUNT_ID, agentId);
    harness.agents.seed({ accountId: ACCOUNT_ID, key: "sdr-bot" });

    for (const attempt of [use(), use(agentUrl("sdr-bot"), bound)]) {
      await expect(attempt).rejects.toMatchObject({
        statusCode: 403,
        code: ErrorCodes.AGENT_NOT_ALLOWED,
      });
    }
  });

  it("stamps the last use at most once a minute, and never waits for it", async () => {
    const touch = vi.spyOn(harness.grants, "touchLastUsed");
    await use();
    const lastUsed = async () =>
      (await harness.list.execute(ACCOUNT_ID))[0]!.lastUsedAt;
    expect(await lastUsed()).toBe("2026-12-08T10:00:00.000Z");

    vi.advanceTimersByTime(30 * 1000);
    await use();
    expect(await lastUsed()).toBe("2026-12-08T10:00:00.000Z");
    vi.advanceTimersByTime(31 * 1000);
    await use();
    expect(await lastUsed()).toBe("2026-12-08T10:01:01.000Z");

    touch.mockRejectedValueOnce(new Error("db down"));
    await expect(use()).resolves.toBeDefined();
  });
});
