import { describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  delete: vi.fn(),
}));
vi.mock("@/core/http/httpClient", () => ({ httpClient: http }));

const { HttpContactImportRepository } = await import(
  "./HttpContactImportRepository"
);

describe("HttpContactImportRepository", () => {
  const repository = new HttpContactImportRepository();

  it("uploads the file as multipart, telling its progress", async () => {
    const file = new File(["Nome\nAna"], "lista.csv", { type: "text/csv" });
    const onProgress = vi.fn();
    await repository.upload(file, { onProgress });

    const [url, body, config] = http.post.mock.calls[0];
    expect(url).toBe("/contacts/imports");
    expect((body as FormData).get("file")).toBe(file);
    expect(config).toMatchObject({ timeout: 0 });
    config.onUploadProgress({ progress: 0.5 });
    config.onUploadProgress({});
    expect(onProgress.mock.calls).toEqual([[0.5], [0]]);
  });

  it("reaches each route of an import", async () => {
    await repository.start("i1", { Email: "email" });
    await repository.cancel("i1");
    await repository.remove("i1");
    await repository.active();
    await repository.get("i1");
    await repository.list({ limit: 20, cursor: "c" });

    expect(http.post.mock.calls.slice(1).map(([url, body]) => [url, body])).toEqual([
      ["/contacts/imports/i1/start", { mapping: { Email: "email" } }],
      ["/contacts/imports/i1/cancel", undefined],
    ]);
    expect(http.delete).toHaveBeenCalledWith("/contacts/imports/i1");
    expect(http.get.mock.calls.map(([url]) => url)).toEqual([
      "/contacts/imports/active",
      "/contacts/imports/i1",
      "/contacts/imports",
    ]);
    expect(http.get.mock.calls[2][1]).toMatchObject({
      params: { limit: 20, cursor: "c" },
    });
  });
});
