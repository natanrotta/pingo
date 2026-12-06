import { mockLoggerProvider } from "@test/mocks/providers.mock";
import { ErrorCodes } from "@shared/error/error-codes";
import {
  fromHeader,
  MillionSendEmailProvider,
} from "./millionsend-email.provider";

const KEY = "ms_secret_key_1234";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const DOMAINS = {
  object: "list",
  data: [
    {
      id: "d1",
      name: "cuidda.digital",
      status: "verified",
      capabilities: { sending: "enabled", receiving: "disabled" },
      shared: false,
    },
    {
      id: "d2",
      name: "acme.millionsend.email",
      status: "verified",
      capabilities: { sending: "enabled", receiving: "enabled" },
      shared: true,
      sending_mode: "reply_only",
    },
    {
      id: "d3",
      name: "pending.com",
      status: "pending",
      capabilities: { sending: "enabled" },
    },
    {
      id: "d4",
      name: "off.com",
      status: "verified",
      capabilities: { sending: "disabled" },
    },
  ],
};

const USAGE = {
  object: "usage",
  plan: "free",
  limits: { emails_per_day: 100 },
  today: { emails_sent: 7, resets_at: "2026-12-06T00:00:00.000Z" },
};

describe("MillionSendEmailProvider", () => {
  const fetchMock = vi.fn();
  const logger = mockLoggerProvider();
  const sut = new MillionSendEmailProvider(logger);

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    // Nothing the provider logs carries the key.
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain(KEY);
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain(KEY);
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain(KEY);
  });

  const route = (byPath: Record<string, () => Response>) =>
    fetchMock.mockImplementation(async (url: URL) => {
      const handler = byPath[url.pathname];
      if (!handler) throw new Error(`unexpected ${url.pathname}`);
      return handler();
    });

  it("reads the quota and which domains can send campaigns, with the key as a Bearer", async () => {
    route({
      "/usage": () => json(200, USAGE),
      "/domains": () => json(200, DOMAINS),
    });

    await expect(sut.checkAccount(KEY)).resolves.toEqual({
      dailyLimit: 100,
      sentToday: 7,
      resetsAt: new Date("2026-12-06T00:00:00.000Z"),
      domains: [
        { id: "d1", name: "cuidda.digital", canSendCampaigns: true },
        { id: "d2", name: "acme.millionsend.email", canSendCampaigns: false },
        { id: "d3", name: "pending.com", canSendCampaigns: false },
        { id: "d4", name: "off.com", canSendCampaigns: false },
      ],
    });
    for (const [url, init] of fetchMock.mock.calls as [URL, RequestInit][]) {
      expect(url.origin).toBe("https://api.millionsend.com");
      // The key never rides the URL; only the domains' page does.
      expect(url.search).not.toContain(KEY);
      expect((init.headers as Record<string, string>)["Authorization"]).toBe(
        `Bearer ${KEY}`,
      );
      expect(init.redirect).toBe("error");
      expect(init.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it("has no daily limit when the plan does not say one, and logs it", async () => {
    route({
      "/usage": () =>
        json(200, { limits: { emails_per_day: null }, today: null }),
      "/domains": () => json(200, { data: [] }),
    });
    await expect(sut.checkAccount(KEY)).resolves.toMatchObject({
      dailyLimit: null,
      sentToday: 0,
      resetsAt: null,
    });
    expect(logger.info).toHaveBeenCalledWith(
      { path: "usage", outcome: "no_daily_cap" },
      "MillionSend",
    );
  });

  it("never sends campaigns from the shared inbox domain, whatever its mode", async () => {
    route({
      "/usage": () => json(200, USAGE),
      "/domains": () =>
        json(200, {
          data: [
            {
              id: "s1",
              name: "a.millionsend.email",
              status: "verified",
              capabilities: { sending: "enabled" },
              shared: true,
              sending_mode: "open",
            },
            {
              id: "s2",
              name: "b.millionsend.email",
              status: "verified",
              capabilities: { sending: "enabled" },
              shared: true,
              sending_mode: "receive_only",
            },
          ],
          has_more: false,
        }),
    });
    const { domains } = await sut.checkAccount(KEY);
    expect(domains.map((domain) => domain.canSendCampaigns)).toEqual([
      false,
      false,
    ]);
  });

  it("walks every page of domains", async () => {
    const domain = (id: string) => ({
      id,
      name: `${id}.com`,
      status: "verified",
      capabilities: { sending: "enabled" },
      shared: false,
    });
    fetchMock.mockImplementation(async (url: URL) => {
      if (url.pathname === "/usage") return json(200, USAGE);
      expect(url.searchParams.get("limit")).toBe("100");
      return url.searchParams.get("after") === "d2"
        ? json(200, { data: [domain("d3")], has_more: false })
        : json(200, { data: [domain("d1"), domain("d2")], has_more: true });
    });
    const { domains } = await sut.checkAccount(KEY);
    expect(domains.map((item) => item.name)).toEqual([
      "d1.com",
      "d2.com",
      "d3.com",
    ]);
  });

  it("is KEY_INVALID on a 401, and the error does not carry the key", async () => {
    route({
      "/usage": () =>
        json(401, {
          statusCode: 401,
          name: "invalid_api_key",
          message: "API key is invalid",
        }),
      "/domains": () => json(401, {}),
    });
    const error = await sut.checkAccount(KEY).catch((e: unknown) => e);
    expect(error).toMatchObject({
      statusCode: 422,
      code: ErrorCodes.EMAIL_PROVIDER_KEY_INVALID,
    });
    expect(JSON.stringify(error)).not.toContain(KEY);
    expect(String((error as Error).stack)).not.toContain(KEY);
  });

  it("is UNAVAILABLE when it does not answer, fails or answers something else", async () => {
    fetchMock.mockRejectedValue(
      Object.assign(new DOMException("timed out", "TimeoutError")),
    );
    await expect(sut.checkAccount(KEY)).rejects.toMatchObject({
      statusCode: 503,
      code: ErrorCodes.EMAIL_PROVIDER_UNAVAILABLE,
    });

    route({
      "/usage": () => json(502, {}),
      "/domains": () => json(200, DOMAINS),
    });
    await expect(sut.checkAccount(KEY)).rejects.toMatchObject({
      code: ErrorCodes.EMAIL_PROVIDER_UNAVAILABLE,
    });

    route({
      "/usage": () => new Response("<html>proxy</html>", { status: 200 }),
      "/domains": () => json(200, DOMAINS),
    });
    await expect(sut.checkAccount(KEY)).rejects.toMatchObject({
      code: ErrorCodes.EMAIL_PROVIDER_UNAVAILABLE,
    });
  });

  const email = {
    fromName: "Cuidda",
    fromEmail: "contato@cuidda.digital",
    to: "ana@x.com",
    replyTo: "oi@cuidda.digital",
    subject: "[Teste] Oi",
    html: "<p>Oi</p>",
    tags: { pingo_kind: "test", pingo_template: "t-1" },
    idempotencyKey: "key-1",
  };

  it("sends one e-mail in the wire format, with tags and an idempotency key", async () => {
    route({ "/emails": () => json(200, { id: "em_1" }) });
    await expect(sut.send(KEY, email)).resolves.toEqual({ id: "em_1" });
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.pathname).toBe("/emails");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      Authorization: `Bearer ${KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": "key-1",
    });
    expect(JSON.parse(init.body as string)).toEqual({
      from: "Cuidda <contato@cuidda.digital>",
      to: ["ana@x.com"],
      subject: "[Teste] Oi",
      html: "<p>Oi</p>",
      reply_to: "oi@cuidda.digital",
      tags: [
        { name: "pingo_kind", value: "test" },
        { name: "pingo_template", value: "t-1" },
      ],
    });
  });

  it("is REJECTED with MillionSend's error name only, never its message", async () => {
    route({
      "/emails": () =>
        json(429, {
          name: "daily_quota_exceeded",
          message: "ana@x.com is over the quota",
        }),
    });
    const error = await sut.send(KEY, email).catch((e: unknown) => e);
    expect(error).toMatchObject({
      statusCode: 422,
      code: ErrorCodes.EMAIL_PROVIDER_REJECTED,
      details: { reason: "daily_quota_exceeded", status: 429 },
    });
    expect(JSON.stringify(error)).not.toContain("ana@x.com");

    route({
      "/emails": () => json(403, { name: "Not A Name!", message: "x" }),
    });
    await expect(sut.send(KEY, email)).rejects.toMatchObject({
      details: { reason: "http_403", status: 403 },
    });
  });

  it("registers a webhook with Pingo's endpoint, events and its own secret", async () => {
    route({
      "/webhooks": () =>
        json(200, { object: "webhook", id: "wh_1", signing_secret: "whsec_x" }),
    });
    await expect(
      sut.createWebhook(KEY, {
        endpoint: "https://api.pingo.app/api/webhooks/millionsend/c-1",
        events: ["email.sent", "email.delivered"],
        signingSecret: "whsec_c2VjcmV0",
      }),
    ).resolves.toEqual({ id: "wh_1" });
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.pathname).toBe("/webhooks");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      endpoint: "https://api.pingo.app/api/webhooks/millionsend/c-1",
      events: ["email.sent", "email.delivered"],
      signing_secret: "whsec_c2VjcmV0",
    });
    // Nothing logged carries the secret.
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain("whsec_");
  });

  it("deletes a webhook, one already gone included", async () => {
    route({
      "/webhooks/wh_1": () =>
        json(200, { object: "webhook", id: "wh_1", deleted: true }),
    });
    await expect(sut.deleteWebhook(KEY, "wh_1")).resolves.toBeUndefined();
    expect((fetchMock.mock.calls[0] as [URL, RequestInit])[1].method).toBe(
      "DELETE",
    );
    route({ "/webhooks/wh_1": () => json(404, { name: "not_found" }) });
    await expect(sut.deleteWebhook(KEY, "wh_1")).resolves.toBeUndefined();
    route({ "/webhooks/wh_1": () => json(500, {}) });
    await expect(sut.deleteWebhook(KEY, "wh_1")).rejects.toMatchObject({
      code: ErrorCodes.EMAIL_PROVIDER_UNAVAILABLE,
    });
  });

  it("reads the domain's tracking and its CNAME, and turns it on", async () => {
    const domain = (on: boolean) => ({
      object: "domain",
      id: "d1",
      name: "cuidda.digital",
      status: "verified",
      open_tracking: on,
      click_tracking: on,
      tracking_subdomain: on ? "links" : null,
      records: [
        {
          record: "SPF",
          name: "send",
          type: "MX",
          ttl: "Auto",
          status: "verified",
          value: "x",
        },
        ...(on
          ? [
              {
                record: "Tracking",
                name: "links.cuidda.digital",
                type: "CNAME",
                ttl: "Auto",
                status: "pending",
                value: "track.millionsend-dns.com",
              },
            ]
          : []),
      ],
    });
    route({ "/domains/d1": () => json(200, domain(false)) });
    await expect(sut.domainTracking(KEY, "d1")).resolves.toEqual({
      name: "cuidda.digital",
      openTracking: false,
      clickTracking: false,
      subdomain: null,
      trackingRecord: null,
    });

    route({ "/domains/d1": () => json(200, domain(true)) });
    await expect(sut.enableTracking(KEY, "d1", "links")).resolves.toEqual({
      name: "cuidda.digital",
      openTracking: true,
      clickTracking: true,
      subdomain: "links",
      trackingRecord: {
        name: "links.cuidda.digital",
        type: "CNAME",
        value: "track.millionsend-dns.com",
        status: "pending",
      },
    });
    const [url, init] = fetchMock.mock.calls[1] as [URL, RequestInit];
    expect(url.pathname).toBe("/domains/d1");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string)).toEqual({
      open_tracking: true,
      click_tracking: true,
      tracking_subdomain: "links",
    });
  });

  it("reads the usage of the day alone, for the sending loop", async () => {
    route({ "/usage": () => json(200, USAGE) });
    await expect(sut.usage(KEY)).resolves.toEqual({
      dailyLimit: USAGE.limits.emails_per_day,
      sentToday: USAGE.today.emails_sent,
      resetsAt: new Date(USAGE.today.resets_at),
    });
    route({ "/usage": () => json(401, {}) });
    await expect(sut.usage(KEY)).rejects.toMatchObject({
      code: ErrorCodes.EMAIL_PROVIDER_KEY_INVALID,
    });
  });

  it("sends the one-click unsubscribe headers of RFC 8058 with the link", async () => {
    route({ "/emails": () => json(200, { id: "em_3" }) });
    await sut.send(KEY, {
      ...email,
      unsubscribeUrl: "https://api.x/api/email/unsubscribe/r.sig",
    });
    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(JSON.parse(init.body as string).headers).toEqual({
      "List-Unsubscribe": "<https://api.x/api/email/unsubscribe/r.sig>",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
  });

  it("quotes a sender name with a special, as RFC 5322 asks", async () => {
    route({ "/emails": () => json(200, { id: "em_2" }) });
    await sut.send(KEY, { ...email, fromName: "Acme, Inc." });
    const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(JSON.parse(init.body as string).from).toBe(
      '"Acme, Inc." <contato@cuidda.digital>',
    );
  });
});

describe("fromHeader", () => {
  it.each([
    ["Cuidda", "Cuidda <a@b.com>"],
    ["Cuidda Saúde", "Cuidda Saúde <a@b.com>"],
    ["Acme, Inc.", '"Acme, Inc." <a@b.com>'],
    ["Dr. Ana", '"Dr. Ana" <a@b.com>'],
    ["A\\B (x)", '"A\\\\B (x)" <a@b.com>'],
    ['Say "hi"', '"Say \\"hi\\"" <a@b.com>'],
  ])("%s", (name, expected) => {
    expect(fromHeader(name, "a@b.com")).toBe(expected);
  });
});
