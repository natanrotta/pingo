import {
  clientMetadataDispatcher,
  HttpClientMetadataFetcher,
} from "./http-client-metadata.fetcher";
import { BadRequestError } from "@shared/error";

const { assertSafeOutboundUrl } = vi.hoisted(() => ({
  assertSafeOutboundUrl: vi.fn<(url: string) => Promise<void>>(),
}));
vi.mock("@shared/util/ssrf-guard", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  assertSafeOutboundUrl,
}));

const URL_ID = "https://client.example/oauth/metadata.json";

describe("HttpClientMetadataFetcher", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const sut = new HttpClientMetadataFetcher();
  const answer = (
    body: string | ReadableStream<Uint8Array> | null,
    status = 200,
  ): void => {
    fetchMock.mockResolvedValue(new Response(body, { status }));
  };

  beforeEach(() => {
    vi.clearAllMocks();
    assertSafeOutboundUrl.mockResolvedValue(undefined);
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reads the document as JSON", async () => {
    answer(JSON.stringify({ client_id: URL_ID }));
    expect(await sut.fetch(URL_ID)).toEqual({ client_id: URL_ID });
  });

  it("gets it once, follows no redirect, waits a bounded time, through the agent that checks the address it connects to", async () => {
    answer("{}");
    await sut.fetch(URL_ID);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(URL_ID);
    expect(init).toMatchObject({
      method: "GET",
      redirect: "manual",
      dispatcher: clientMetadataDispatcher,
    });
    expect(init!.signal).toBeInstanceOf(AbortSignal);
    // No credential and no cookie ever goes with it.
    expect(init!.headers).toEqual({ Accept: "application/json" });
  });

  it("checks the address before any connection, and connects to nothing it refuses (SSRF)", async () => {
    assertSafeOutboundUrl.mockRejectedValue(
      new BadRequestError("Outbound URL blocked: private address"),
    );
    expect(await sut.fetch(URL_ID)).toBeNull();
    expect(assertSafeOutboundUrl).toHaveBeenCalledWith(URL_ID);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    "http://client.example/metadata.json",
    "https://169.254.169.254/",
    "https://client.example:22/metadata.json",
    "https://user:pass@client.example/metadata.json",
    "file:///etc/passwd",
    "mcp_registered",
  ])("never resolves or fetches %s: it is no metadata URL", async (url) => {
    expect(await sut.fetch(url)).toBeNull();
    expect(assertSafeOutboundUrl).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["a redirect", 302],
    ["not found", 404],
    ["an error", 500],
    ["an empty answer", 204],
  ])("reads nothing from %s", async (_, status) => {
    answer(null, status);
    expect(await sut.fetch(URL_ID)).toBeNull();
  });

  it("stops reading a document longer than 16 KB", async () => {
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(4096).fill(0x20));
      },
    });
    answer(endless);
    expect(await sut.fetch(URL_ID)).toBeNull();
    expect(pulled).toBeLessThan(10);
  });

  it("reads nothing from an answer that is not JSON, a timeout or a network error", async () => {
    answer("<html>");
    expect(await sut.fetch(URL_ID)).toBeNull();
    fetchMock.mockRejectedValue(new DOMException("late", "TimeoutError"));
    expect(await sut.fetch(URL_ID)).toBeNull();
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    expect(await sut.fetch(URL_ID)).toBeNull();
  });
});
