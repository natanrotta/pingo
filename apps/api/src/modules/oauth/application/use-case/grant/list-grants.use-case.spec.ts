import {
  ACCOUNT_ID,
  makeOAuthHarness,
} from "@modules/oauth/test/oauth-harness";

describe("ListGrantsUseCase", () => {
  let harness: ReturnType<typeof makeOAuthHarness>;

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-08T10:00:00.000Z") });
    harness = makeOAuthHarness();
  });
  afterEach(() => vi.useRealTimers());

  it("is empty for an account nobody connected to", async () => {
    expect(await harness.list.execute(ACCOUNT_ID)).toEqual([]);
  });

  it("lists each authorization with its client and its agent, newest first", async () => {
    const sdr = harness.agents.seed({
      accountId: ACCOUNT_ID,
      name: "SDR Bot",
      color: 4,
    });
    const support = harness.agents.seed({
      accountId: ACCOUNT_ID,
      name: "Suporte",
    });
    await harness.connect(sdr.id);
    vi.advanceTimersByTime(1000);
    await harness.connect(support.id);

    const grants = await harness.list.execute(ACCOUNT_ID);
    expect(grants).toEqual([
      {
        id: expect.any(String) as string,
        client: { name: "Claude", kind: "registered", uri: null },
        agent: {
          id: support.id,
          name: "Suporte",
          color: 0,
          active: true,
          deleted: false,
        },
        createdAt: "2026-12-08T10:00:01.000Z",
        lastUsedAt: null,
      },
      expect.objectContaining({
        agent: expect.objectContaining({
          id: sdr.id,
          name: "SDR Bot",
          color: 4,
        }) as object,
        createdAt: "2026-12-08T10:00:00.000Z",
      }) as object,
    ]);
    expect(JSON.stringify(grants)).not.toMatch(/pg[acr]_/);
  });

  it("never shows another account's authorizations", async () => {
    const agent = harness.agents.seed({ accountId: ACCOUNT_ID });
    await harness.connect(agent.id);
    expect(await harness.list.execute("account-2")).toEqual([]);
  });

  it("keeps the authorization of a deleted agent listed, marked as deleted", async () => {
    const agent = harness.agents.seed({
      accountId: ACCOUNT_ID,
      name: "SDR Bot",
    });
    await harness.connect(agent.id);
    await harness.agents.softDelete(ACCOUNT_ID, agent.id);

    expect((await harness.list.execute(ACCOUNT_ID))[0]!.agent).toMatchObject({
      name: "SDR Bot",
      deleted: true,
      active: false,
    });
  });
});
