import { describe, expect, it, vi } from "vitest";
import { HttpAccountWebhookRepository } from "./HttpAccountWebhookRepository";

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/core/http/httpClient", () => ({
  setRequestAccount: vi.fn(),
  httpClient: { get, post },
}));

describe("HttpAccountWebhookRepository", () => {
  const repo = new HttpAccountWebhookRepository();
  it("sends filters without a tenant override and forwards cancellation", async () => {
    const { signal } = new AbortController();
    const params = { view: "history" as const, eventId: "e1", httpCode: 429 };
    await repo.operations(params, signal);
    expect(get).toHaveBeenCalledWith("/account-webhooks/operations", {
      params,
      signal,
    });
  });
  it("distinguishes individual and bulk replay", async () => {
    post
      .mockResolvedValueOnce({ resent: 1 })
      .mockResolvedValueOnce({ resent: 75 });
    expect(await repo.resend("w", "d")).toBe(1);
    expect(await repo.resend("w")).toBe(75);
    expect(post.mock.calls).toEqual([
      ["/account-webhooks/w/deliveries/d/resend"],
      ["/account-webhooks/w/deliveries/resend"],
    ]);
  });
});
