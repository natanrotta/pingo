import { beforeEach, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({
  delete: vi.fn(),
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
}));
vi.mock("@/core/http/httpClient", () => ({ httpClient: http }));

const { HttpAiNoticeRepository } = await import("./HttpAiNoticeRepository");

beforeEach(() => {
  vi.clearAllMocks();
});

it("reads and changes the settings on /ai/notifications", async () => {
  const repository = new HttpAiNoticeRepository();
  const signal = new AbortController().signal;
  await repository.get(signal);
  await repository.update({ approvalsOn: false, body: null });

  expect(http.get.mock.calls).toEqual([["/ai/notifications", { signal }]]);
  expect(http.patch.mock.calls).toEqual([
    ["/ai/notifications", { approvalsOn: false, body: null }],
  ]);
});

it("connects, reads the QR of and removes the notifier on its own routes", async () => {
  const repository = new HttpAiNoticeRepository();
  const signal = new AbortController().signal;
  await repository.connectNotifier();
  await repository.getNotifierQr(signal);
  await repository.removeNotifier();

  expect(http.post.mock.calls).toEqual([
    ["/ai/notifications/notifier/connect"],
  ]);
  expect(http.get.mock.calls).toEqual([
    ["/ai/notifications/notifier/qr", { signal }],
  ]);
  expect(http.delete.mock.calls).toEqual([["/ai/notifications/notifier"]]);
});

it("sends the code to a number and confirms it", async () => {
  const repository = new HttpAiNoticeRepository();
  await repository.sendCode("5554999990000");
  await repository.confirmCode("123456");

  expect(http.post.mock.calls).toEqual([
    ["/ai/notifications/phone/code", { phone: "5554999990000" }],
    ["/ai/notifications/phone/confirm", { code: "123456" }],
  ]);
});

it("asks for the preview of what is on the form", async () => {
  const repository = new HttpAiNoticeRepository();
  const signal = new AbortController().signal;
  const input = { type: "approval" as const, body: "{contexto}" };
  await repository.preview(input, signal);

  expect(http.post.mock.calls).toEqual([
    ["/ai/notifications/preview", input, { signal }],
  ]);
});
