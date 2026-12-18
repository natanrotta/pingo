import axios, {
  AxiosError,
  AxiosHeaders,
  type AxiosAdapter,
  type InternalAxiosRequestConfig,
} from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorCodes } from "@pingo/shared-types";
import {
  httpClient,
  setAuthExpiredHandler,
  setRequestAccount,
} from "./httpClient";

const CSRF_COOKIE = "pingo_csrf";

function setCsrfCookie(value: string | null) {
  document.cookie = value
    ? `${CSRF_COOKIE}=${value}; path=/`
    : `${CSRF_COOKIE}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

/** First call: 401 AUTH_TOKEN_EXPIRED; every later call: 200 `{ ok, data }`. */
function expiringAdapter(): AxiosAdapter {
  let calls = 0;
  return async (config: InternalAxiosRequestConfig) => {
    calls += 1;
    if (calls === 1) {
      const response = {
        data: {
          ok: false,
          error: {
            message: "Token expired",
            code: ErrorCodes.AUTH_TOKEN_EXPIRED,
          },
        },
        status: 401,
        statusText: "Unauthorized",
        headers: {},
        config,
      };
      throw new AxiosError("401", "ERR_BAD_REQUEST", config, null, response);
    }
    return {
      data: { ok: true, data: { retried: true } },
      status: 200,
      statusText: "OK",
      headers: new AxiosHeaders(),
      config,
    };
  };
}

const spyOnRefresh = () =>
  vi.spyOn(axios, "post").mockResolvedValue({ data: {} });

describe("httpClient silent refresh", () => {
  const originalAdapter = httpClient.defaults.adapter;
  let refreshSpy: ReturnType<typeof spyOnRefresh>;

  beforeEach(() => {
    httpClient.defaults.adapter = expiringAdapter();
    refreshSpy = spyOnRefresh();
  });

  afterEach(() => {
    httpClient.defaults.adapter = originalAdapter;
    refreshSpy.mockRestore();
    setRequestAccount();
    setCsrfCookie(null);
  });

  it("sends the CSRF double-submit header with the refresh and replays the request", async () => {
    setCsrfCookie("csrf-abc");

    const data = await httpClient.get("/devices");

    expect(data).toEqual({ retried: true });
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    const [url, body, config] = refreshSpy.mock.calls[0]!;
    expect(url).toMatch(/\/auth\/refresh$/);
    expect(body).toEqual({});
    expect(config).toMatchObject({
      withCredentials: true,
      headers: { "X-CSRF-Token": "csrf-abc" },
    });
  });

  it("shares a bounded refresh and limits every caller to one replay", async () => {
    let attempts = 0;
    httpClient.defaults.adapter = (config) => {
      attempts++;
      return expiringAdapter()(config);
    };
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => httpClient.get("/devices")),
    );
    expect(results.every((result) => result.status === "rejected")).toBe(true);
    expect(attempts).toBe(20);
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(refreshSpy.mock.calls[0]?.[2]).toMatchObject({ timeout: 15_000 });
  });

  it("never replays a write on a generic proxy 401", async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw new AxiosError("401", "ERR_BAD_REQUEST", config, null, {
        config,
        data: "Unauthorized",
        status: 401,
        statusText: "Unauthorized",
        headers: {},
      });
    });
    httpClient.defaults.adapter = adapter;
    await expect(httpClient.post("/contacts", {})).rejects.toMatchObject({
      statusCode: 401,
    });
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(refreshSpy).not.toHaveBeenCalled();
  });

  it("drops a pending write when the active account changes", async () => {
    setRequestAccount("a");
    refreshSpy.mockImplementationOnce(async () => {
      setRequestAccount("b");
      return { data: {} };
    });
    const adapter = vi.fn(expiringAdapter());
    httpClient.defaults.adapter = adapter;
    const error = await httpClient
      .post("/contacts", {})
      .catch((e: unknown) => e);
    expect(axios.isCancel(error)).toBe(true);
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  it("cancels one waiter without interrupting another request", async () => {
    const controller = new AbortController();
    let finish!: () => void;
    refreshSpy.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () => resolve({ data: {} });
      }),
    );
    const a = httpClient
      .get("/devices", {
        signal: controller.signal,
        adapter: expiringAdapter(),
      })
      .catch((e: unknown) => e);
    const b = httpClient.get("/contacts", { adapter: expiringAdapter() });
    await vi.waitFor(() => expect(refreshSpy).toHaveBeenCalledTimes(1));
    controller.abort();
    expect(axios.isCancel(await a)).toBe(true);
    finish();
    await expect(b).resolves.toEqual({ retried: true });
    expect(refreshSpy).toHaveBeenCalledTimes(1);
  });

  it("settles all waiters on refusal and accepts a later refresh", async () => {
    const expired = vi.fn();
    setAuthExpiredHandler(expired);
    refreshSpy.mockRejectedValueOnce(
      new AxiosError("denied", "ERR_BAD_REQUEST", undefined, null, {
        status: 401,
        statusText: "Unauthorized",
        data: {},
        headers: {},
        config: { headers: new AxiosHeaders() },
      }),
    );
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        httpClient.get("/contacts", { adapter: expiringAdapter() }),
      ),
    );
    for (const result of results) {
      expect(result).toMatchObject({
        status: "rejected",
        reason: { statusCode: 401, code: ErrorCodes.AUTH_TOKEN_EXPIRED },
      });
    }
    expect(expired).toHaveBeenCalledTimes(1);
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    await expect(httpClient.get("/devices")).resolves.toEqual({
      retried: true,
    });
    expect(refreshSpy).toHaveBeenCalledTimes(2);
  });

  it("keeps session data on a transient refresh failure", async () => {
    sessionStorage.setItem("@pingo-web:test", "pending");
    refreshSpy.mockRejectedValueOnce(new AxiosError("timeout"));
    await expect(httpClient.get("/devices")).rejects.toMatchObject({
      statusCode: 0,
    });
    expect(sessionStorage.getItem("@pingo-web:test")).toBe("pending");
    sessionStorage.removeItem("@pingo-web:test");
  });

  it("omits the header when there is no CSRF cookie", async () => {
    await httpClient.get("/devices");

    const [, , config] = refreshSpy.mock.calls[0]!;
    expect(
      (config as { headers: Record<string, string> }).headers,
    ).not.toHaveProperty("X-CSRF-Token");
  });
});

describe("httpClient cancellation", () => {
  const originalAdapter = httpClient.defaults.adapter;

  afterEach(() => {
    httpClient.defaults.adapter = originalAdapter;
  });

  it("rejects an aborted request as a cancellation, not a network error", async () => {
    httpClient.defaults.adapter = (config) =>
      new Promise((_resolve, reject) => {
        config.signal?.addEventListener?.("abort", () =>
          reject(new axios.CanceledError(undefined, undefined, config)),
        );
      });
    const controller = new AbortController();

    const request = httpClient.get("/devices", { signal: controller.signal });
    controller.abort();

    const error = await request.catch((e: unknown) => e);
    expect(axios.isCancel(error)).toBe(true);
  });
});
