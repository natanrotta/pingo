import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { queryKeys } from "@/core/query/queryKeys";
import { makeAiNoticeSettings } from "@/test/factories";

const aiNotices = vi.hoisted(() => ({
  get: vi.fn(),
  update: vi.fn(),
  connectNotifier: vi.fn(),
  getNotifierQr: vi.fn(),
  removeNotifier: vi.fn(),
  sendCode: vi.fn(),
  confirmCode: vi.fn(),
  preview: vi.fn(),
}));
vi.mock("@/core/di/repositories", () => ({ repositories: { aiNotices } }));

const handleError = vi.fn();
vi.mock("@/core/query/useErrorHandler", () => ({
  useErrorHandler: () => ({ handleError }),
}));
// jsdom has no canvas to draw the code on.
vi.mock("qrcode", () => ({
  default: { toDataURL: () => Promise.resolve("data:image/png;base64,QR") },
}));

const {
  useAiNoticePreview,
  useAiNoticeSettings,
  useAiNotifierPairing,
  useConfirmAiNoticeCode,
  useConnectAiNotifier,
  useRemoveAiNotifier,
  useSendAiNoticeCode,
  useUpdateAiNoticeSettings,
} = await import("./useAiNotices");

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, invalidate, wrapper };
}

const keys = queryKeys.aiActions;
const SETTINGS = makeAiNoticeSettings();

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useAiNoticeSettings", () => {
  it("reads the settings under their own key", async () => {
    aiNotices.get.mockResolvedValue(SETTINGS);
    const { client, wrapper } = setup();
    const { result } = renderHook(() => useAiNoticeSettings(), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual(SETTINGS));
    expect(client.getQueryData(keys.notices())).toEqual(SETTINGS);
  });
});

describe("the changes of the notices", () => {
  const changed = makeAiNoticeSettings({ handoffsOn: true });
  const cases = [
    ["update", useUpdateAiNoticeSettings, { handoffsOn: true }, [{ handoffsOn: true }]],
    ["connectNotifier", useConnectAiNotifier, undefined, []],
    ["removeNotifier", useRemoveAiNotifier, undefined, []],
    ["sendCode", useSendAiNoticeCode, "5554999990000", ["5554999990000"]],
    ["confirmCode", useConfirmAiNoticeCode, "123456", ["123456"]],
  ] as const;

  it.each(cases)(
    "%s puts the answer in the cache, with no second read",
    async (method, useHook, input, args) => {
      aiNotices[method].mockResolvedValue(changed);
      const { client, invalidate, wrapper } = setup();
      client.setQueryData(keys.notices(), SETTINGS);
      const { result } = renderHook(() => useHook(), { wrapper });

      await act(() =>
        (result.current.mutateAsync as (value: unknown) => Promise<unknown>)(
          input,
        ),
      );

      expect(aiNotices[method]).toHaveBeenCalledWith(...args);
      expect(client.getQueryData(keys.notices())).toEqual(changed);
      expect(invalidate).not.toHaveBeenCalled();
      expect(aiNotices.get).not.toHaveBeenCalled();
    },
  );

  it.each(cases)(
    "%s reports a refusal and keeps what was there",
    async (method, useHook, input) => {
      const refusal = new Error("refused");
      aiNotices[method].mockRejectedValue(refusal);
      const { client, wrapper } = setup();
      client.setQueryData(keys.notices(), SETTINGS);
      const { result } = renderHook(() => useHook(), { wrapper });

      await act(async () => {
        await (
          result.current.mutateAsync as (value: unknown) => Promise<unknown>
        )(input).catch(() => undefined);
      });

      expect(handleError).toHaveBeenCalledWith(refusal);
      expect(client.getQueryData(keys.notices())).toEqual(SETTINGS);
    },
  );
});

describe("useAiNotifierPairing", () => {
  it("does nothing while it is not active", () => {
    const { wrapper } = setup();
    renderHook(() => useAiNotifierPairing(false), { wrapper });

    expect(aiNotices.connectNotifier).not.toHaveBeenCalled();
    expect(aiNotices.getNotifierQr).not.toHaveBeenCalled();
  });

  it("connects once, draws the QR of its own route, and reads the settings again once connected", async () => {
    aiNotices.connectNotifier.mockResolvedValue(SETTINGS);
    aiNotices.getNotifierQr.mockResolvedValue({
      status: "QR_PENDING",
      qr: "2@code",
    });
    const { invalidate, wrapper } = setup();
    const { result } = renderHook(() => useAiNotifierPairing(true), {
      wrapper,
    });

    await waitFor(() =>
      expect(result.current.qrDataUrl).toBe("data:image/png;base64,QR"),
    );
    expect(result.current.state).toBe("waiting");
    expect(aiNotices.connectNotifier).toHaveBeenCalledTimes(1);
    expect(invalidate).not.toHaveBeenCalled();

    aiNotices.getNotifierQr.mockResolvedValue({ status: "CONNECTED", qr: null });
    act(() => result.current.checkNow());

    await waitFor(() => expect(result.current.state).toBe("connected"));
    expect(result.current.qrDataUrl).toBeNull();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: keys.notices() });
  });

  it("fails when the connect is refused, and tries again on retry", async () => {
    aiNotices.connectNotifier.mockRejectedValueOnce(new Error("refused"));
    const { wrapper } = setup();
    const { result } = renderHook(() => useAiNotifierPairing(true), {
      wrapper,
    });

    await waitFor(() => expect(result.current.state).toBe("failed"));
    expect(handleError).toHaveBeenCalled();
    expect(aiNotices.getNotifierQr).not.toHaveBeenCalled();

    aiNotices.connectNotifier.mockResolvedValue(SETTINGS);
    aiNotices.getNotifierQr.mockResolvedValue({
      status: "QR_PENDING",
      qr: "2@code",
    });
    act(() => result.current.retry());

    await waitFor(() => expect(result.current.state).toBe("waiting"));
    expect(aiNotices.connectNotifier).toHaveBeenCalledTimes(2);
  });
});

describe("useAiNoticePreview", () => {
  it("asks for what is on the form and keeps the text before it meanwhile", async () => {
    aiNotices.preview.mockResolvedValueOnce({ text: "first" });
    const { wrapper } = setup();
    const { result, rerender } = renderHook(
      ({ body }: { body: string }) =>
        useAiNoticePreview({ type: "approval", body }),
      { wrapper, initialProps: { body: "{contexto} {sim} {nao}" } },
    );
    await waitFor(() => expect(result.current.data).toEqual({ text: "first" }));

    let answer: (value: { text: string }) => void = () => undefined;
    aiNotices.preview.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    rerender({ body: "{contexto} {sim} {nao}!" });

    await waitFor(() => expect(result.current.isPlaceholderData).toBe(true));
    expect(result.current.data).toEqual({ text: "first" });
    await act(async () => answer({ text: "second" }));
    await waitFor(() =>
      expect(result.current.data).toEqual({ text: "second" }),
    );
    expect(aiNotices.preview).toHaveBeenLastCalledWith(
      { type: "approval", body: "{contexto} {sim} {nao}!" },
      expect.anything(),
    );
  });

  it("does not ask while it is off", () => {
    const { wrapper } = setup();
    renderHook(() => useAiNoticePreview({ type: "approval", body: "" }, false), {
      wrapper,
    });

    expect(aiNotices.preview).not.toHaveBeenCalled();
  });
});
