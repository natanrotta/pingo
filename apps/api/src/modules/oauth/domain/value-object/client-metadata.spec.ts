import {
  DEFAULT_CLIENT_NAME,
  isMetadataDocumentUrl,
  readClientMetadata,
} from "./client-metadata";

describe("isMetadataDocumentUrl", () => {
  it.each([
    "https://claude.ai/oauth/client-metadata.json",
    "https://client.example:8443/meta",
    "https://client.example/meta?v=1",
  ])("accepts %s", (url) => {
    expect(isMetadataDocumentUrl(url)).toBe(true);
  });

  it.each([
    ["http", "http://client.example/meta"],
    ["no path of its own", "https://client.example/"],
    ["no path at all", "https://client.example"],
    ["a fragment", "https://client.example/meta#x"],
    ["credentials", "https://u:p@client.example/meta"],
    ["dot segments", "https://client.example/a/../meta"],
    [
      "an upper-case host, not how a URL is written",
      "https://Client.example/meta",
    ],
    ["a service port", "https://client.example:22/meta"],
    ["a registered id", "mcp_0123456789abcdef"],
    ["too long", `https://client.example/${"a".repeat(2000)}`],
  ])("refuses %s", (_, url) => {
    expect(isMetadataDocumentUrl(url)).toBe(false);
  });
});

describe("readClientMetadata", () => {
  const valid = {
    client_name: "Claude",
    redirect_uris: ["https://claude.ai/cb", "http://localhost/cb"],
    client_uri: "https://claude.ai",
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    software_id: "ignored",
  };

  it("keeps the name, the redirect URIs and the site", () => {
    expect(readClientMetadata(valid)).toEqual({
      name: "Claude",
      redirectUris: ["https://claude.ai/cb", "http://localhost/cb"],
      clientUri: "https://claude.ai",
    });
  });

  it("needs only redirect URIs", () => {
    expect(
      readClientMetadata({ redirect_uris: ["https://c.example/cb"] }),
    ).toEqual({
      name: DEFAULT_CLIENT_NAME,
      redirectUris: ["https://c.example/cb"],
      clientUri: null,
    });
  });

  it("cleans the name a stranger chose: one line, no hidden characters, 120 at most", () => {
    const read = readClientMetadata({
      ...valid,
      client_name: `  Pingo\u202e\n(official)\u200b ${"x".repeat(200)}`,
    });
    expect(read).toMatchObject({
      name: expect.stringMatching(/^Pingo \(official\) x+$/) as string,
    });
    expect((read as { name: string }).name).toHaveLength(120);
    expect(readClientMetadata({ ...valid, client_name: " \n " })).toMatchObject(
      { name: DEFAULT_CLIENT_NAME },
    );
  });

  it("drops a site that is not https", () => {
    expect(
      readClientMetadata({ ...valid, client_uri: "javascript:alert(1)" }),
    ).toMatchObject({ clientUri: null });
  });

  it.each([
    ["none", undefined],
    ["an empty list", []],
    ["not a list", "https://c.example/cb"],
    ["one that is not https", ["https://c.example/cb", "http://c.example/cb"]],
    ["a script", ["javascript:alert(1)"]],
    [
      "more than ten",
      Array.from({ length: 11 }, (_, i) => `https://c.example/${i}`),
    ],
  ])("refuses redirect URIs: %s", (_, redirect_uris) => {
    expect(readClientMetadata({ ...valid, redirect_uris })).toBe(
      "invalid_redirect_uri",
    );
  });

  it.each([
    [
      "a client that authenticates with a secret",
      { token_endpoint_auth_method: "client_secret_basic" },
    ],
    ["a secret", { client_secret: "s" }],
    ["the implicit grant", { grant_types: ["implicit"] }],
    [
      "client credentials",
      { grant_types: ["authorization_code", "client_credentials"] },
    ],
    ["no authorization code", { grant_types: ["refresh_token"] }],
    ["the token response type", { response_types: ["token"] }],
  ])("refuses %s", (_, override) => {
    expect(readClientMetadata({ ...valid, ...override })).toBe(
      "invalid_client_metadata",
    );
  });

  it.each([null, "x", 1, []])("refuses %j, which is no object", (raw) => {
    expect(readClientMetadata(raw)).toBe("invalid_client_metadata");
  });
});
