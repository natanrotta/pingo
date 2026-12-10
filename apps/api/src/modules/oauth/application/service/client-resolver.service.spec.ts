import {
  makeOAuthHarness,
  REDIRECT_URI,
} from "@modules/oauth/test/oauth-harness";

const URL_ID = "https://client.example/oauth/metadata.json";
const document = (overrides: Record<string, unknown> = {}) => ({
  client_id: URL_ID,
  client_name: "Claude",
  redirect_uris: [REDIRECT_URI],
  ...overrides,
});

describe("OAuthClientResolver", () => {
  let harness: ReturnType<typeof makeOAuthHarness>;

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-08T10:00:00.000Z") });
    harness = makeOAuthHarness();
  });
  afterEach(() => vi.useRealTimers());

  it("knows a registered client by the id it was given", async () => {
    const clientId = await harness.registerClient();
    const client = await harness.resolver.resolve(clientId);
    expect(client).toMatchObject({ clientId, kind: "registered" });
    expect(harness.fetcher.fetched).toEqual([]);
  });

  it("knows no id nobody registered, and fetches nothing for it", async () => {
    expect(await harness.resolver.resolve("mcp_unknown")).toBeNull();
    expect(
      await harness.resolver.resolve("http://client.example/m"),
    ).toBeNull();
    expect(harness.fetcher.fetched).toEqual([]);
  });

  it("reads a client's metadata document from the URL that is its id", async () => {
    harness.fetcher.documents.set(URL_ID, document());
    const client = await harness.resolver.resolve(URL_ID);
    expect(client).toMatchObject({
      clientId: URL_ID,
      kind: "metadata_document",
      name: "Claude",
    });
    expect(client!.allowsRedirect(REDIRECT_URI)).toBe(true);
  });

  it("keeps the copy for an hour, then reads the document again", async () => {
    harness.fetcher.documents.set(URL_ID, document());
    await harness.resolver.resolve(URL_ID);
    vi.advanceTimersByTime(59 * 60 * 1000);
    await harness.resolver.resolve(URL_ID);
    expect(harness.fetcher.fetched).toHaveLength(1);

    harness.fetcher.documents.set(
      URL_ID,
      document({ redirect_uris: ["https://client.example/new"] }),
    );
    vi.advanceTimersByTime(2 * 60 * 1000);
    const client = await harness.resolver.resolve(URL_ID);
    expect(harness.fetcher.fetched).toHaveLength(2);
    expect(client!.allowsRedirect(REDIRECT_URI)).toBe(false);
  });

  it("never falls back to a stale copy when the document cannot be read", async () => {
    harness.fetcher.documents.set(URL_ID, document());
    await harness.resolver.resolve(URL_ID);
    harness.fetcher.documents.clear();
    vi.advanceTimersByTime(61 * 60 * 1000);
    expect(await harness.resolver.resolve(URL_ID)).toBeNull();
  });

  it.each([
    ["cannot be read (a refused address, an error, too big)", null],
    [
      "names another client_id",
      document({ client_id: "https://other.example/m" }),
    ],
    ["names no client_id", document({ client_id: undefined })],
    [
      "has no valid redirect URI",
      document({ redirect_uris: ["javascript:1"] }),
    ],
    [
      "asks for a client secret",
      document({ token_endpoint_auth_method: "client_secret_post" }),
    ],
    ["is no object", "<html>"],
  ])("knows no client whose document %s", async (_, body) => {
    if (body !== null) harness.fetcher.documents.set(URL_ID, body);
    expect(await harness.resolver.resolve(URL_ID)).toBeNull();
    expect(harness.clients.rows.size).toBe(0);
  });
});
