import {
  ACCOUNT_ID,
  makeOAuthHarness,
  MCP_URL,
  USER_ID,
} from "@modules/oauth/test/oauth-harness";
import { ErrorCodes } from "@shared/error/error-codes";

describe("RevokeGrantUseCase", () => {
  let harness: ReturnType<typeof makeOAuthHarness>;
  let clientId: string;
  let tokens: { access_token: string; refresh_token: string };
  let grantId: string;

  beforeEach(async () => {
    harness = makeOAuthHarness();
    const agent = harness.agents.seed({ accountId: ACCOUNT_ID });
    ({ clientId, tokens } = await harness.connect(agent.id));
    grantId = (await harness.list.execute(ACCOUNT_ID))[0]!.id;
  });

  const revoke = (accountId = ACCOUNT_ID, id = grantId) =>
    harness.revoke.execute({ accountId, userId: USER_ID, grantId: id });

  it("cuts the access and the refresh token at once, and unlists the authorization", async () => {
    await revoke();

    await expect(
      harness.authenticate.execute({
        token: tokens.access_token,
        resource: { url: MCP_URL, agentKey: null },
      }),
    ).rejects.toMatchObject({ statusCode: 401 });
    await expect(
      harness.refresh.execute({
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
        client_id: clientId,
      }),
    ).rejects.toMatchObject({ error: "invalid_grant" });
    expect(harness.grants.tokens).toEqual([]);
    expect(await harness.list.execute(ACCOUNT_ID)).toEqual([]);
    expect(harness.logger.info).toHaveBeenCalledWith(
      { accountId: ACCOUNT_ID, userId: USER_ID, grantId },
      "oauth grant revoked",
    );
  });

  it("leaves the other authorizations of the account alone", async () => {
    const other = harness.agents.seed({ accountId: ACCOUNT_ID });
    const { tokens: kept } = await harness.connect(other.id);
    await revoke();
    await expect(
      harness.authenticate.execute({
        token: kept.access_token,
        resource: { url: MCP_URL, agentKey: null },
      }),
    ).resolves.toBeDefined();
  });

  it.each([
    ["another account's authorization", () => revoke("account-2")],
    ["one that does not exist", () => revoke(ACCOUNT_ID, "missing")],
    ["one already revoked", async () => (await revoke(), revoke())],
  ])("answers not found for %s", async (_, attempt) => {
    await expect(attempt()).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.OAUTH_GRANT_NOT_FOUND,
    });
  });

  it("another account cannot cut this one's access", async () => {
    await revoke("account-2").catch(() => undefined);
    await expect(
      harness.authenticate.execute({
        token: tokens.access_token,
        resource: { url: MCP_URL, agentKey: null },
      }),
    ).resolves.toBeDefined();
  });
});
